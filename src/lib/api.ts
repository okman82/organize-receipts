import type { EngineConfig, ExtractResponse, ReceiptData } from "../../shared/receipt";
import { currentEngine } from "./engine";
import { blobToBase64 } from "./image";
import { API_BASE } from "./platform";

const TIMEOUT_MS = 90_000;

/** Waits before each retry; free and low tiers allow only a few requests per minute. */
const RETRY_DELAYS_MS = [3_000, 8_000, 20_000];
/**
 * Rate-limited (429) or the AI provider failing upstream (502–504): worth trying again.
 * 500 means server misconfiguration (e.g. no API key) and 4xx a bad request, which retrying won't fix.
 */
const RETRYABLE = new Set([429, 502, 503, 504]);

export async function extractReceipt(
  blob: Blob,
  size: { width: number; height: number },
  onRetry?: (attempt: number) => void,
): Promise<ReceiptData> {
  const image = await blobToBase64(blob);
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestOnce(image, size, currentEngine());
    } catch (e) {
      const retryable = e instanceof ExtractFailure && e.retryable;
      if (!retryable || attempt >= RETRY_DELAYS_MS.length) throw e;
      onRetry?.(attempt + 1);
      await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
    }
  }
}

export class ExtractFailure extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/**
 * Settings' "연결 확인": reads a small drawn test receipt with `engine`, so a wrong key or model shows
 * up before real receipts are sent. Costs one small request.
 */
export async function testEngine(engine: EngineConfig): Promise<void> {
  await requestOnce(await testImage(), { width: 360, height: 480 }, engine, true);
}

async function testImage(): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = 360;
  canvas.height = 480;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111";
  ctx.font = "bold 26px sans-serif";
  ctx.fillText("테스트 상점", 40, 70);
  ctx.font = "20px sans-serif";
  ["2026-01-01 12:00", "아메리카노 1   3,000", "합계        3,000원"].forEach((t, i) => ctx.fillText(t, 40, 140 + i * 50));
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.85));
  return blobToBase64(blob);
}

async function requestOnce(
  image: string,
  size: { width: number; height: number },
  engine: EngineConfig | null,
  checkOnly = false,
): Promise<ReceiptData> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/extract`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image, mediaType: "image/jpeg", ...size, ...(engine ? { engine } : {}), ...(checkOnly ? { checkOnly } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "TimeoutError")
      throw new ExtractFailure("응답이 없습니다. 잠시 후 다시 시도하세요.", true);
    throw new ExtractFailure("서버에 연결하지 못했습니다. 같은 Wi-Fi인지, 서버가 켜져 있는지 확인하세요.", true);
  }
  let body: ExtractResponse;
  try {
    body = (await res.json()) as ExtractResponse;
  } catch {
    throw new ExtractFailure(`서버 응답 오류 (${res.status})`, RETRYABLE.has(res.status));
  }
  if ("error" in body)
    throw new ExtractFailure(body.detail ? `${body.error} (AI 회사 답: ${body.detail})` : body.error, RETRYABLE.has(res.status));
  if (!("data" in body)) return undefined as unknown as ReceiptData; // "연결 확인" passed (ok: true)
  return body.data;
}

/** Runs tasks with at most `limit` in flight. */
export async function runPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await task(item);
  });
  await Promise.all(workers);
}
