import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ReceiptDataSchema, type ExtractRequest, type ReceiptData } from "../shared/receipt.js";
import { ExtractError, SYSTEM_PROMPT, userPrompt } from "./prompt.js";

/** Accurate enough for receipts at a fraction of Opus' price; the user can pick another in settings. */
const DEFAULT_MODEL = "claude-sonnet-5-5";
function content(req: ExtractRequest): Anthropic.MessageParam["content"] {
  return [
    { type: "image", source: { type: "base64", media_type: req.mediaType, data: req.image } },
    { type: "text", text: userPrompt(req) },
  ];
}

/** Claude with the user's own Anthropic key, using structured outputs. */
export async function extractWithClaude(req: ExtractRequest, apiKey: string, model?: string): Promise<ReceiptData> {
  const client = new Anthropic({ apiKey });
  const response = await client.messages.parse({
    model: model || DEFAULT_MODEL,
    max_tokens: 16000,
    output_config: { effort: "medium", format: zodOutputFormat(ReceiptDataSchema) },
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: content(req) }],
  });

  if (response.stop_reason === "refusal") throw new ExtractError(422, "이 이미지는 인식할 수 없습니다.");
  if (response.stop_reason === "max_tokens") throw new ExtractError(502, "응답이 너무 길어 잘렸습니다.");
  if (!response.parsed_output) throw new ExtractError(502, "인식 결과를 해석하지 못했습니다.");
  return response.parsed_output;
}

export function claudeHttpError(error: unknown): { status: number; message: string } | null {
  if (error instanceof Anthropic.AuthenticationError)
    return { status: 401, message: "Claude API 키가 올바르지 않습니다. 설정에서 키를 확인하세요." };
  if (error instanceof Anthropic.PermissionDeniedError)
    return { status: 401, message: "이 API 키로는 이 모델을 쓸 수 없습니다. 설정에서 키와 모델을 확인하세요." };
  if (error instanceof Anthropic.NotFoundError)
    return { status: 400, message: "Claude 모델을 찾을 수 없습니다. 설정의 모델 이름을 확인하세요." };
  if (error instanceof Anthropic.RateLimitError)
    return { status: 429, message: "요청이 많거나 사용 한도를 넘었습니다. 잠시 후 다시 시도하세요." };
  if (error instanceof Anthropic.BadRequestError) return { status: 400, message: `요청 오류: ${error.message}` };
  if (error instanceof Anthropic.APIConnectionError)
    return { status: 502, message: "Claude 서버에 연결하지 못했습니다." };
  if (error instanceof Anthropic.APIError)
    return { status: 502, message: `Claude API 오류 (${error.status ?? "연결 실패"})` };
  return null;
}
