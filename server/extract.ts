import type { ExtractRequest, ReceiptData } from "../shared/receipt";
import { claudeHttpError, extractWithClaude } from "./claude";
import { extractWithGemini, geminiHttpError } from "./gemini";
import { ExtractError } from "./prompt";

export type Provider = "claude" | "gemini";

const MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Recognition engine, chosen by EXTRACT_PROVIDER in .env (gemini | claude).
 * When unset, uses Gemini if GEMINI_API_KEY is present, otherwise Claude.
 */
export function currentProvider(): Provider {
  const value = process.env.EXTRACT_PROVIDER?.trim().toLowerCase();
  if (value === "claude" || value === "gemini") return value;
  if (value) throw new ExtractError(500, `EXTRACT_PROVIDER 값 "${value}"는 지원하지 않습니다 (gemini 또는 claude).`);
  return process.env.GEMINI_API_KEY ? "gemini" : "claude";
}

export async function extractReceipt(req: ExtractRequest): Promise<ReceiptData> {
  if (!MEDIA_TYPES.has(req.mediaType)) throw new ExtractError(400, "지원하지 않는 이미지 형식입니다.");
  if (!req.image) throw new ExtractError(400, "이미지가 비어 있습니다.");
  return currentProvider() === "gemini" ? extractWithGemini(req) : extractWithClaude(req);
}

/** Maps any thrown error to an HTTP status and a user-facing Korean message. */
export function toHttpError(error: unknown): { status: number; message: string } {
  if (error instanceof ExtractError) return { status: error.status, message: error.message };
  const mapped = claudeHttpError(error) ?? geminiHttpError(error);
  if (mapped) return mapped;
  // Errors raised before any request is sent, most often missing Claude credentials.
  if (error instanceof Error) {
    const missingKey = !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN;
    const hint = missingKey ? " (.env 파일에 GEMINI_API_KEY 또는 ANTHROPIC_API_KEY를 설정하세요)" : "";
    return { status: 500, message: `서버 오류${hint}: ${error.message}` };
  }
  return { status: 500, message: "알 수 없는 서버 오류" };
}
