import { PROVIDERS, type EngineConfig, type ExtractRequest, type Provider, type ReceiptData } from "../shared/receipt.js";
import { claudeHttpError, extractWithClaude } from "./claude.js";
import { checkGeminiKey, extractWithGemini, geminiHttpError } from "./gemini.js";
import { ApiError } from "@google/genai";
import Anthropic from "@anthropic-ai/sdk";
import { extractWithOpenAI, OpenAIError, openaiHttpError } from "./openai.js";
import { ExtractError } from "./prompt.js";

const MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * The engine for a request: the user's own (sent from their device), otherwise — for local development
 * only — a key in .env. The deployed server holds no key, so users must set their own.
 */
export function resolveEngine(engine: EngineConfig | undefined): EngineConfig {
  if (engine) {
    if (!PROVIDERS.includes(engine.provider)) throw new ExtractError(400, `지원하지 않는 AI 엔진입니다: ${engine.provider}`);
    if (!engine.apiKey?.trim()) throw new ExtractError(401, "설정에서 AI 엔진의 API 키를 넣어 주세요.");
    return { ...engine, apiKey: engine.apiKey.trim() };
  }
  const env = envEngine();
  if (!env) throw new ExtractError(401, "설정에서 AI 엔진과 API 키를 넣어 주세요.");
  return env;
}

function envEngine(): EngineConfig | null {
  // Deployed servers (see server/firebase.ts) never use a key of their own, even one left in their environment.
  if (process.env.USER_KEYS_ONLY) return null;
  const wanted = process.env.EXTRACT_PROVIDER?.trim().toLowerCase() as Provider | undefined;
  const keys: Record<Provider, string | undefined> = {
    gemini: process.env.GEMINI_API_KEY,
    claude: process.env.ANTHROPIC_API_KEY,
    openai: process.env.OPENAI_API_KEY,
  };
  const provider = wanted && PROVIDERS.includes(wanted) ? wanted : PROVIDERS.find((p) => keys[p]);
  const apiKey = provider && keys[provider];
  if (!provider || !apiKey) return null;
  return { provider, apiKey };
}

/** Engine named for logs and /api/info; null when nothing is configured on the server. */
export function serverProvider(): Provider | null {
  return envEngine()?.provider ?? null;
}

export async function extractReceipt(req: ExtractRequest): Promise<ReceiptData> {
  if (!MEDIA_TYPES.has(req.mediaType)) throw new ExtractError(400, "지원하지 않는 이미지 형식입니다.");
  if (!req.image) throw new ExtractError(400, "이미지가 비어 있습니다.");
  const { provider, apiKey, model } = resolveEngine(req.engine);
  const m = model?.trim() || undefined;
  const data =
    provider === "gemini"
      ? await extractWithGemini(req, apiKey, m)
      : provider === "claude"
        ? await extractWithClaude(req, apiKey, m)
        : await extractWithOpenAI(req, apiKey, m);
  return { ...data, corners: normalizeCorners(data.corners, req.width, req.height) };
}

/**
 * Puts the AI's corners into the form the app crops with: 0–1000 coordinates, clockwise from top-left.
 * Models other than Gemini sometimes list the corners in another order or answer in pixels; left as
 * they were, the app would skip cropping or cut the wrong area. Unusable answers become [] (no crop).
 */
export function normalizeCorners(corners: { x: number; y: number }[], width?: number, height?: number): { x: number; y: number }[] {
  if (corners.length !== 4 || corners.some((c) => !Number.isFinite(c.x) || !Number.isFinite(c.y))) return [];
  let pts = corners.map((c) => ({ x: c.x, y: c.y }));
  // Pixel answers: anything past 1000 can't be a 0–1000 ratio.
  if (pts.some((p) => p.x > 1000 || p.y > 1000)) {
    if (!width || !height) return [];
    pts = pts.map((p) => ({ x: (p.x / width) * 1000, y: (p.y / height) * 1000 }));
  }
  // Clockwise around the center (y grows downward), then start at the corner nearest the top-left.
  const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
  const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
  pts.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  const start = pts.reduce((bi, p, i) => (p.x + p.y < pts[bi].x + pts[bi].y ? i : bi), 0);
  return [0, 1, 2, 3].map((k) => {
    const p = pts[(start + k) % 4];
    return { x: Math.round(Math.max(0, Math.min(1000, p.x))), y: Math.round(Math.max(0, Math.min(1000, p.y))) };
  });
}

/** Maps any thrown error to an HTTP status and a user-facing Korean message. */
export function toHttpError(error: unknown): { status: number; message: string } {
  if (error instanceof ExtractError) return { status: error.status, message: error.message };
  const mapped = claudeHttpError(error) ?? geminiHttpError(error) ?? openaiHttpError(error);
  if (mapped) return mapped;
  if (error instanceof Error) return { status: 500, message: `서버 오류: ${error.message}` };
  return { status: 500, message: "알 수 없는 서버 오류" };
}

/**
 * "연결 확인": Gemini only lists models (fast, unaffected by free-tier congestion); the other engines
 * read the small test image the app sends, which also proves they accept photos.
 */
export async function checkEngine(req: ExtractRequest): Promise<void> {
  const engine = resolveEngine(req.engine);
  if (engine.provider === "gemini") return checkGeminiKey(engine.apiKey);
  await extractReceipt(req);
}

/** The AI company's own error message, short and with the user's key masked, for the settings screen. */
export function providerDetail(error: unknown, apiKey: string | undefined): string {
  let raw = "";
  if (error instanceof ApiError || error instanceof Anthropic.APIError || error instanceof OpenAIError) raw = error.message;
  if (!raw) return "";
  // SDK messages often wrap the provider's JSON; keep just its "message".
  const inner = /"message"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(raw)?.[1] ?? raw;
  const masked = apiKey ? inner.split(apiKey).join("***") : inner;
  return masked.replace(/\s+/g, " ").trim().slice(0, 200);
}
