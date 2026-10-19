import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ReceiptDataSchema, type ExtractRequest, type ReceiptData } from "../shared/receipt";
import { ExtractError, SYSTEM_PROMPT, USER_PROMPT } from "./prompt";

const MODEL = "claude-opus-5-5";

let client: Anthropic | undefined;

export async function extractWithClaude(req: ExtractRequest): Promise<ReceiptData> {
  client ??= new Anthropic();

  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: zodOutputFormat(ReceiptDataSchema) },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: req.mediaType, data: req.image } },
          { type: "text", text: USER_PROMPT },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") throw new ExtractError(422, "이 이미지는 인식할 수 없습니다.");
  if (response.stop_reason === "max_tokens") throw new ExtractError(502, "응답이 너무 길어 잘렸습니다.");
  if (!response.parsed_output) throw new ExtractError(502, "인식 결과를 해석하지 못했습니다.");
  return response.parsed_output;
}

export function claudeHttpError(error: unknown): { status: number; message: string } | null {
  if (error instanceof Anthropic.AuthenticationError)
    return { status: 500, message: "서버의 ANTHROPIC_API_KEY가 올바르지 않습니다." };
  if (error instanceof Anthropic.RateLimitError)
    return { status: 429, message: "요청이 많습니다. 잠시 후 다시 시도하세요." };
  if (error instanceof Anthropic.BadRequestError) return { status: 400, message: `요청 오류: ${error.message}` };
  if (error instanceof Anthropic.APIError)
    return { status: 502, message: `Claude API 오류 (${error.status ?? "연결 실패"})` };
  return null;
}
