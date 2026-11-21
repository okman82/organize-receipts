import { z } from "zod";
import { ReceiptDataSchema, type ExtractRequest, type ReceiptData } from "../shared/receipt.js";
import { ExtractError, SYSTEM_PROMPT, userPrompt } from "./prompt.js";

/** Small, image-capable and cheap; the user can pick another in settings. */
const DEFAULT_MODEL = "gpt-5.4-mini";
const API_URL = "https://api.openai.com/v1/chat/completions";
const TIMEOUT_MS = 55_000;

const { $schema: _, ...RESPONSE_SCHEMA } = z.toJSONSchema(ReceiptDataSchema);

/** HTTP failure from the OpenAI API, kept apart so it maps to a clear message. */
export class OpenAIError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** ChatGPT with the user's own OpenAI key (Chat Completions, JSON schema response). */
export async function extractWithOpenAI(req: ExtractRequest, apiKey: string, model?: string): Promise<ReceiptData> {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model: model || DEFAULT_MODEL,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:${req.mediaType};base64,${req.image}` } },
            { type: "text", text: userPrompt(req) },
          ],
        },
      ],
      // Not strict: strict mode requires every property to be required with no optional extras.
      response_format: { type: "json_schema", json_schema: { name: "receipt", schema: RESPONSE_SCHEMA, strict: false } },
    }),
  }).catch((error: unknown) => {
    if (error instanceof Error && error.name === "TimeoutError") throw new ExtractError(504, "AI 응답이 늦어 다시 시도합니다.");
    throw new ExtractError(502, "OpenAI 서버에 연결하지 못했습니다.");
  });

  const body = (await res.json().catch(() => null)) as {
    error?: { message?: string };
    choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[];
  } | null;
  if (!res.ok) throw new OpenAIError(res.status, body?.error?.message ?? `HTTP ${res.status}`);

  const choice = body?.choices?.[0];
  if (choice?.message?.refusal) throw new ExtractError(422, "이 이미지는 인식할 수 없습니다.");
  if (choice?.finish_reason === "length") throw new ExtractError(502, "응답이 너무 길어 잘렸습니다.");
  let json: unknown;
  try {
    json = JSON.parse(choice?.message?.content ?? "");
  } catch {
    throw new ExtractError(502, "인식 결과를 해석하지 못했습니다.");
  }
  const parsed = ReceiptDataSchema.safeParse(json);
  if (!parsed.success) throw new ExtractError(502, "인식 결과 형식이 올바르지 않습니다.");
  return parsed.data;
}

export function openaiHttpError(error: unknown): { status: number; message: string } | null {
  if (!(error instanceof OpenAIError)) return null;
  if (error.status === 401) return { status: 401, message: "OpenAI API 키가 올바르지 않습니다. 설정에서 키를 확인하세요." };
  if (error.status === 403) return { status: 401, message: "이 OpenAI 키로는 이 모델을 쓸 수 없습니다." };
  if (error.status === 404) return { status: 400, message: "OpenAI 모델을 찾을 수 없습니다. 설정의 모델 이름을 확인하세요." };
  if (error.status === 429)
    return /quota|billing/i.test(error.message)
      ? { status: 402, message: "OpenAI 계정의 크레딧이 없습니다. 결제 설정을 확인하세요." }
      : { status: 429, message: "요청이 많습니다. 잠시 후 다시 시도하세요." };
  if (error.status === 400) return { status: 400, message: `요청 오류: ${error.message}` };
  return { status: 502, message: `OpenAI API 오류 (${error.status})` };
}
