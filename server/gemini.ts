import { createHash } from "node:crypto";
import { ApiError, createPartFromBase64, FinishReason, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { ReceiptDataSchema, type ExtractRequest, type ReceiptData } from "../shared/receipt.js";
import { ExtractError, SYSTEM_PROMPT, userPrompt } from "./prompt.js";

/**
 * Tried in order. The free tier caps each model separately (as low as 20 requests a day) and popular
 * models often answer 503 "high demand", so a busy or exhausted model hands the request to the next one.
 * Override with GEMINI_MODELS=a,b,c (or a single GEMINI_MODEL), or per user with the model setting.
 */
const DEFAULT_MODELS = [
  // Latest Flash (3.8) first for the best reading; the rest take over when it's busy or out of quota.
  "gemini-flash-latest",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  // As accurate on the 7-receipt test set (49/49 fields) and the cheapest if the key moves to paid.
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
];
/** How long to skip a model after it says it's busy, when it doesn't say how long. */
const BUSY_COOLDOWN_MS = 30_000;
/** A model that hasn't answered by now hands over to the next one; Firebase Hosting gives up at 60s. */
const MODEL_TIMEOUT_MS = 25_000;
const MAX_COOLDOWN_MS = 24 * 60 * 60_000;

// Same schema the Claude path uses, as plain JSON Schema for responseJsonSchema.
const { $schema: _, ...RESPONSE_SCHEMA } = z.toJSONSchema(ReceiptDataSchema);

/** key + model → time it may be tried again (in-memory; resets when the server restarts). */
const coolingUntil = new Map<string, number>();

/**
 * Reads the receipt with the user's own key. With `model` set only that model is used; otherwise the
 * default chain, each model skipped for a while after it says it's busy or out of quota for this key.
 */
export async function extractWithGemini(req: ExtractRequest, apiKey: string, model?: string): Promise<ReceiptData> {
  const client = new GoogleGenAI({ apiKey });
  const keyId = createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
  const cool = new Map<string, number>(); // this key's view of coolingUntil, by model
  const models = model ? [model] : configuredModels();
  for (const m of models) cool.set(m, coolingUntil.get(`${keyId}:${m}`) ?? 0);

  const now = Date.now();
  const ready = models.filter((m) => cool.get(m)! <= now);
  // If every model is cooling down, still try the one that frees up first rather than failing outright.
  const order = ready.length ? ready : [...models].sort((a, b) => cool.get(a)! - cool.get(b)!).slice(0, 1);

  let lastError: unknown;
  for (const m of order) {
    try {
      return await callModel(client, m, req);
    } catch (error) {
      if (isTimeout(error)) {
        lastError = new ExtractError(504, "AI 응답이 늦어 다시 시도합니다.");
        coolingUntil.set(`${keyId}:${m}`, Date.now() + BUSY_COOLDOWN_MS);
        console.warn(`[gemini] ${m} → no answer in ${MODEL_TIMEOUT_MS / 1000}s, trying next model`);
        continue;
      }
      if (!(error instanceof ApiError) || ![404, 429, 500, 503].includes(error.status)) throw error;
      lastError = error;
      // 404: this model isn't available to the key; don't ask it again today.
      const wait = error.status === 404 ? MAX_COOLDOWN_MS : retryDelayMs(error) ?? BUSY_COOLDOWN_MS;
      coolingUntil.set(`${keyId}:${m}`, Date.now() + Math.min(wait, MAX_COOLDOWN_MS));
      console.warn(`[gemini] ${m} → ${error.status}, trying next model`);
    }
  }
  throw lastError;
}

async function callModel(ai: GoogleGenAI, model: string, req: ExtractRequest): Promise<ReceiptData> {
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [createPartFromBase64(req.image, req.mediaType), { text: userPrompt(req) }] }],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      responseMimeType: "application/json",
      responseJsonSchema: RESPONSE_SCHEMA,
      abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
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

/** Google sends how long to wait in the error details (`"retryDelay":"57303s"`); a daily quota says hours. */
function retryDelayMs(error: ApiError): number | null {
  const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(error.message);
  return m ? Number(m[1]) * 1000 : null;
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
  if (error.status === 400) return { status: 400, message: `요청 오류: ${error.message}` };
  return { status: 502, message: `제미나이 API 오류 (${error.status})` };
}
