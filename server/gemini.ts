import { ApiError, createPartFromBase64, FinishReason, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { ReceiptDataSchema, type ExtractRequest, type ReceiptData } from "../shared/receipt";
import { ExtractError, SYSTEM_PROMPT, USER_PROMPT } from "./prompt";

/** The "latest" alias tracks the current Flash model, which is the one offered on the free tier. */
const DEFAULT_MODEL = "gemini-flash-latest";

// Same schema the Claude path uses, as plain JSON Schema for responseJsonSchema.
const { $schema: _, ...RESPONSE_SCHEMA } = z.toJSONSchema(ReceiptDataSchema);

let client: GoogleGenAI | undefined;

export async function extractWithGemini(req: ExtractRequest): Promise<ReceiptData> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new ExtractError(500, ".env 파일에 GEMINI_API_KEY를 설정하세요.");
  client ??= new GoogleGenAI({ apiKey });

  const response = await client.models.generateContent({
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    contents: [{ role: "user", parts: [createPartFromBase64(req.image, req.mediaType), { text: USER_PROMPT }] }],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      responseMimeType: "application/json",
      responseJsonSchema: RESPONSE_SCHEMA,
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

export function geminiHttpError(error: unknown): { status: number; message: string } | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 429)
    return { status: 429, message: "제미나이 무료 사용 한도를 넘었습니다. 잠시 후(또는 내일) 다시 시도하세요." };
  if (error.status === 400 && /api key/i.test(error.message))
    return { status: 500, message: "서버의 GEMINI_API_KEY가 올바르지 않습니다." };
  if (error.status === 401 || error.status === 403)
    return { status: 500, message: "GEMINI_API_KEY 권한 오류입니다. AI Studio에서 키를 확인하세요." };
  if (error.status === 404) return { status: 500, message: "GEMINI_MODEL에 지정한 모델을 찾을 수 없습니다." };
  if (error.status === 400) return { status: 400, message: `요청 오류: ${error.message}` };
  return { status: 502, message: `제미나이 API 오류 (${error.status})` };
}
