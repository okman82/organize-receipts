import type { ExtractResponse, ReceiptData } from "../../shared/receipt";
import { blobToBase64 } from "./image";

const TIMEOUT_MS = 90_000;

export async function extractReceipt(blob: Blob): Promise<ReceiptData> {
  let res: Response;
  try {
    res = await fetch("/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: await blobToBase64(blob), mediaType: "image/jpeg" }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "TimeoutError") throw new Error("응답이 없습니다. 잠시 후 다시 시도하세요.");
    throw new Error("서버에 연결하지 못했습니다. 같은 Wi-Fi인지, 서버가 켜져 있는지 확인하세요.");
  }
  let body: ExtractResponse;
  try {
    body = (await res.json()) as ExtractResponse;
  } catch {
    throw new Error(`서버 응답 오류 (${res.status})`);
  }
  if ("error" in body) throw new Error(body.error);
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
