import type { IncomingMessage, ServerResponse } from "node:http";
import type { ExtractRequest, ExtractResponse } from "../shared/receipt";
import { currentProvider, extractReceipt, toHttpError } from "./extract";

const MAX_BODY_BYTES = 15 * 1024 * 1024;

/**
 * POST /api/extract — body: { image: base64, mediaType }. Shared by the Vite dev server, server/index.ts
 * and the Cloud Function. The image only lives in memory for the duration of the request: it is
 * forwarded to the AI provider and never written to disk or logged.
 */
export async function handleExtract(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") return send(res, 405, { error: "POST만 지원합니다." });
  try {
    const { status, body } = await runExtract(await readBody(req));
    send(res, status, body);
  } catch (error) {
    if (error instanceof BodyTooLargeError) return send(res, 413, { error: "이미지가 너무 큽니다." });
    throw error;
  }
}

/** Recognizes the receipt in a raw JSON request body and returns the HTTP response to send. */
export async function runExtract(rawBody: string): Promise<{ status: number; body: ExtractResponse }> {
  try {
    const request = JSON.parse(rawBody) as ExtractRequest;
    return { status: 200, body: { data: await extractReceipt(request) } };
  } catch (error) {
    if (error instanceof SyntaxError) return { status: 400, body: { error: "잘못된 요청 본문입니다." } };
    const { status, message } = toHttpError(error);
    if (status >= 500) console.error("[extract]", error instanceof Error ? error.message : error);
    return { status, body: { error: message } };
  }
}

/** GET /api/info — which recognition engine is active, so the app can say where photos are sent. */
export function handleInfo(_req: IncomingMessage, res: ServerResponse): void {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(infoBody()));
}

export function infoBody(): { provider: string | null } {
  try {
    return { provider: currentProvider() };
  } catch {
    // Misconfigured EXTRACT_PROVIDER; /api/extract reports the details.
    return { provider: null };
  }
}

class BodyTooLargeError extends Error {}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new BodyTooLargeError());
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: ExtractResponse): void {
  res.statusCode = status;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}
