import { createHash } from "node:crypto";
import { ApiError, createPartFromBase64, FinishReason, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { ReceiptDataSchema, type ExtractRequest, type ReceiptData } from "../shared/receipt.js";
import { ExtractError, SYSTEM_PROMPT, userPrompt } from "./prompt.js";

/**
 * Tried in order. The free tier caps each model separately (as low as 20 requests a day) and popular
 * models often answer 503 "high demand", so a busy or exhausted model hands the request to the next one.
 * Override with GEMINI_MODELS=a,b,c (or a single GEMINI_MODEL), or per user with the model setting.
 *
 * Order follows MediBridge's 2026-11-21 test with a new free key: flash-latest and 3.5-flash answered 503,
 * 3.6-flash took ~35s, the Flash-Lite models 1–7s. So the latest Flash goes first (most accurate), then
 * the fast Flash-Lites (49/49 fields on the 7-receipt set), and the slow Flashes last.
 */
const DEFAULT_MODELS = [
  "gemini-flash-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
];
/** 503/500 or no answer: the model is busy for everyone, so skip it for a minute on every key. */
const BUSY_COOLDOWN_MS = 60_000;
/** 429: this key's quota for that model is used up for now. */
const QUOTA_COOLDOWN_MS = 10 * 60_000;
/** 404: the model isn't open to this key (Google closed gemini-2.5-flash to new users in 2026-11). */
const UNAVAILABLE_COOLDOWN_MS = 24 * 60 * 60_000;
/** A model that hasn't answered by now hands over to the next one. */
const MODEL_TIMEOUT_MS = 18_000;
/** Whole request budget: Firebase Hosting and Vercel give up at 60s. */
const TOTAL_TIMEOUT_MS = 55_000;
const RETRY_STATUS = [404, 429, 500, 503];

// Same schema the Claude path uses, as plain JSON Schema for responseJsonSchema.
const { $schema: _, ...RESPONSE_SCHEMA } = z.toJSONSchema(ReceiptDataSchema);

/** "*|model" (busy for everyone) or "keyId|model" → time it may be tried again (in memory). */
const coolingUntil = new Map<string, number>();

const keyIdOf = (apiKey: string) => createHash("sha256").update(apiKey).digest("hex").slice(0, 12);

function coolingLeft(keyId: string, model: string, now: number): number {
  return Math.max(coolingUntil.get(`*|${model}`) ?? 0, coolingUntil.get(`${keyId}|${model}`) ?? 0) - now;
}

function cool(keyId: string, model: string, status: number | "timeout"): void {
  const now = Date.now();
  if (status === "timeout" || status === 500 || status === 503) coolingUntil.set(`*|${model}`, now + BUSY_COOLDOWN_MS);
  else if (status === 429) coolingUntil.set(`${keyId}|${model}`, now + QUOTA_COOLDOWN_MS);
  else if (status === 404) coolingUntil.set(`${keyId}|${model}`, now + UNAVAILABLE_COOLDOWN_MS);
}

/** Models not cooling down first; the cooling ones after, soonest free first (better than failing outright). */
export function orderModels(keyId: string, models: string[], now = Date.now()): string[] {
  const ready = models.filter((m) => coolingLeft(keyId, m, now) <= 0);
  const waiting = models
    .filter((m) => coolingLeft(keyId, m, now) > 0)
    .sort((a, b) => coolingLeft(keyId, a, now) - coolingLeft(keyId, b, now));
  return [...ready, ...waiting];
}

/**
 * Reads the receipt with the user's own key. With `model` set only that model is used; otherwise the
 * default chain, skipping models that were just busy or out of quota, within one overall time budget.
 */
export async function extractWithGemini(req: ExtractRequest, apiKey: string, model?: string): Promise<ReceiptData> {
  const client = new GoogleGenAI({ apiKey });
  const keyId = keyIdOf(apiKey);
  const deadline = Date.now() + TOTAL_TIMEOUT_MS;

  let lastError: unknown = new ExtractError(503, "제미나이 서버가 붐빕니다. 잠시 후 다시 시도합니다.");
  for (const m of orderModels(keyId, model ? [model] : configuredModels())) {
    const left = deadline - Date.now();
    if (left < 3_000) break;
    try {
      return await callModel(client, m, req, Math.min(MODEL_TIMEOUT_MS, left));
    } catch (error) {
      if (isTimeout(error)) {
        lastError = new ExtractError(504, "AI 응답이 늦어 다시 시도합니다.");
        cool(keyId, m, "timeout");
        console.warn(`[gemini] ${m} → no answer in time, trying next model`);
        continue;
      }
      if (!(error instanceof ApiError) || !RETRY_STATUS.includes(error.status)) throw error;
      lastError = error;
      cool(keyId, m, error.status);
      console.warn(`[gemini] ${m} → ${error.status}, trying next model`);
    }
  }
  throw lastError;
}

/**
 * Settings' "연결 확인" for Gemini: lists models to prove the key works. Generating text on the free tier
 * is often stuck behind congestion, which would fail a perfectly good key; listing takes about a second.
 */
export async function checkGeminiKey(apiKey: string): Promise<void> {
  const client = new GoogleGenAI({ apiKey });
  await client.models.list({ config: { pageSize: 1, abortSignal: AbortSignal.timeout(15_000) } });
}

async function callModel(ai: GoogleGenAI, model: string, req: ExtractRequest, timeoutMs: number): Promise<ReceiptData> {
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [createPartFromBase64(req.image, req.mediaType), { text: userPrompt(req) }] }],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      responseMimeType: "application/json",
      responseJsonSchema: RESPONSE_SCHEMA,
      abortSignal: AbortSignal.timeout(timeoutMs),
    },
  });

  const finish = response.candidates?.[0]?.finishReason;
  if (finish === FinishReason.SAFETY || response.promptFeedback?.blockReason)
    throw new ExtractError(422, "이 이미지는 인식할 수 없습니다.");
  if (finish === FinishReason.MAX_TOKENS) throw new ExtractError(502, "응답이 너무 길어 잘렸습니다.");

  let json: unknown;
  try {
    json = JSON.parse(response.text ?? "");
  } catch {
    throw new ExtractError(502, "인식 결과를 해석하지 못했습니다.");
  }
  // Gemini's schema support is looser than strict structured outputs, so validate before trusting it.
  const parsed = ReceiptDataSchema.safeParse(json);
  if (!parsed.success) throw new ExtractError(502, "인식 결과 형식이 올바르지 않습니다.");
  return parsed.data;
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

function configuredModels(): string[] {
  const list = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return list.length ? list : DEFAULT_MODELS;
}

export function geminiHttpError(error: unknown): { status: number; message: string } | null {
  if (!(error instanceof ApiError)) return null;
  // Prepaid billing with no credit left: every model on the key fails the same way, so say so plainly.
  if (error.status === 402)
    return { status: 402, message: "제미나이 키의 이용 크레딧이 없습니다. AI Studio에서 충전하거나 다른 키를 넣어 주세요." };
  if (error.status === 429)
    return { status: 429, message: "제미나이 사용 한도를 넘었습니다. 잠시 후(또는 내일) 다시 시도하세요." };
  if (error.status === 503) return { status: 503, message: "제미나이 서버가 붐빕니다. 잠시 후 다시 시도합니다." };
  if (error.status === 400 && /api key/i.test(error.message))
    return { status: 401, message: "제미나이 API 키가 올바르지 않습니다. 설정에서 키를 확인하세요." };
  if (error.status === 401 || error.status === 403)
    return { status: 401, message: "제미나이 API 키 권한 오류입니다. AI Studio에서 키를 확인하세요." };
  if (error.status === 404) return { status: 400, message: "지정한 제미나이 모델을 찾을 수 없습니다. 설정의 모델 이름을 확인하세요." };
  if (error.status === 400) return { status: 400, message: `요청 오류: ${innerMessage(error.message)}` };
  return { status: 502, message: `제미나이 API 오류 (${error.status})` };
}

/** The SDK message wraps Google's JSON error; keep just its "message" text. */
function innerMessage(raw: string): string {
  return (/"message"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(raw)?.[1] ?? raw).slice(0, 200);
}
