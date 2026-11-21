import type { IncomingMessage, ServerResponse } from "node:http";
import type { ExtractRequest, ExtractResponse } from "../shared/receipt.js";
import { checkEngine, extractReceipt, providerDetail, serverProvider, toHttpError } from "./extract.js";

const MAX_BODY_BYTES = 15 * 1024 * 1024;

/**
 * POST /api/extract — body: { image: base64, mediaType, engine? }. Shared by the Vite dev server, server/index.ts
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
  let request: ExtractRequest;
  try {
    request = JSON.parse(rawBody) as ExtractRequest;
  } catch {
    return { status: 400, body: { error: "잘못된 요청 본문입니다." } };
  }
  try {
    if (request.checkOnly) {
      await checkEngine(request);
      return { status: 200, body: { ok: true } };
    }
    return { status: 200, body: { data: await extractReceipt(request) } };
  } catch (error) {
    const { status, message } = toHttpError(error);
    if (status >= 500) console.error("[extract]", error instanceof Error ? error.message.split(request.engine?.apiKey || "\u0000").join("***") : error);
    // The provider's own wording helps tell a wrong key from a blocked model when setting up.
    const detail = request.checkOnly ? providerDetail(error, request.engine?.apiKey) : "";
    return { status, body: detail ? { error: message, detail } : { error: message } };
  }
}

/** GET /api/info — which recognition engine is active, so the app can say where photos are sent. */
export function handleInfo(_req: IncomingMessage, res: ServerResponse): void {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(infoBody()));
}

/** The engine a key in the server's .env would use (local development); null on the deployed server. */
export function infoBody(): { provider: string | null } {
  return { provider: serverProvider() };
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
