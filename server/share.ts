import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { del, get, put } from "@vercel/blob";
import type { SharedFolder } from "../shared/receipt.js";

/**
 * /api/share — read-only folder sharing. The owner's device publishes a folder's summary (no photos) to
 * a private Vercel Blob; anyone with the link reads it back through GET. Only the device holding the
 * owner key (sent at creation, stored here as a hash) can update or delete it.
 *
 *   GET    ?id=…                          → SharedFolder
 *   POST   { id?, ownerKey, folder }      → { id }   (no id: create a new share; an ended id: 410)
 *   DELETE { id, ownerKey }               → { ok: true }
 */
type Stored = SharedFolder & { ownerHash: string };

const MAX_BODY_BYTES = 512 * 1024;
const MAX_ROWS = 3000;
const MAX_DEPOSITS = 500;
const ID_PATTERN = /^[A-Za-z0-9_-]{16,40}$/;

const pathOf = (id: string) => `shares/${id}.json`;
const hash = (key: string) => createHash("sha256").update(key).digest("hex");

export async function handleShare(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (req.method === "GET") {
      const id = new URL(req.url ?? "", "http://x").searchParams.get("id") ?? "";
      if (!ID_PATTERN.test(id)) return send(res, 400, { error: "잘못된 공유 주소입니다." });
      const stored = await load(id);
      if (!stored) return send(res, 404, { error: "공유가 끝났거나 없는 주소입니다." });
      const { ownerHash: _, ...folder } = stored;
      return send(res, 200, folder);
    }

    const body = JSON.parse(await readBody(req)) as { id?: string; ownerKey?: string; folder?: SharedFolder };
    const ownerKey = body.ownerKey ?? "";
    if (ownerKey.length < 32) return send(res, 400, { error: "공유 열쇠가 없습니다." });

    if (req.method === "DELETE") {
      if (!body.id || !ID_PATTERN.test(body.id)) return send(res, 400, { error: "잘못된 공유 주소입니다." });
      const stored = await load(body.id);
      if (stored && !sameHash(stored.ownerHash, hash(ownerKey))) return send(res, 403, { error: "이 폴더의 주인만 공유를 끌 수 있습니다." });
      if (stored) await del(pathOf(body.id));
      return send(res, 200, { ok: true });
    }

    if (req.method !== "POST") return send(res, 405, { error: "지원하지 않는 요청입니다." });
    const folder = validFolder(body.folder);
    if (!folder) return send(res, 400, { error: "공유할 폴더 내용이 올바르지 않습니다." });

    let id = body.id;
    if (id) {
      if (!ID_PATTERN.test(id)) return send(res, 400, { error: "잘못된 공유 주소입니다." });
      const stored = await load(id);
      // An ended share stays ended: a late update must not bring it back.
      if (!stored) return send(res, 410, { error: "공유가 이미 꺼졌습니다." });
      if (!sameHash(stored.ownerHash, hash(ownerKey))) return send(res, 403, { error: "이 폴더의 주인만 고칠 수 있습니다." });
    } else {
      id = randomBytes(15).toString("base64url");
    }
    const record: Stored = { ...folder, updatedAt: Date.now(), ownerHash: hash(ownerKey) };
    await put(pathOf(id), JSON.stringify(record), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    return send(res, 200, { id });
  } catch (error) {
    if (error instanceof SyntaxError) return send(res, 400, { error: "잘못된 요청 본문입니다." });
    if (error instanceof BodyTooLargeError) return send(res, 413, { error: "폴더 내용이 너무 큽니다." });
    console.error("[share]", error instanceof Error ? error.message : error);
    return send(res, 500, { error: "공유 서버 오류입니다. 잠시 후 다시 시도하세요." });
  }
}

async function load(id: string): Promise<Stored | null> {
  // Read past the CDN cache so viewers see the owner's latest update.
  const found = await get(pathOf(id), { access: "private", useCache: false });
  if (!found) return null;
  return (await new Response(found.stream).json()) as Stored;
}

/** Keeps only the fields a viewer sees; rejects anything malformed. */
function validFolder(folder: SharedFolder | undefined): Omit<SharedFolder, "updatedAt"> | null {
  if (!folder || typeof folder.name !== "string" || !Array.isArray(folder.rows) || folder.rows.length > MAX_ROWS) return null;
  const text = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : null);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
  const deposits = Array.isArray(folder.deposits) ? folder.deposits.slice(0, MAX_DEPOSITS) : [];
  return {
    name: folder.name.slice(0, 100),
    balance: num(folder.balance),
    startBalance: num(folder.startBalance),
    deposits: deposits
      .map((d) => ({ date: text(d?.date, 10) ?? "", amount: num(d?.amount) ?? 0, memo: text(d?.memo) ?? "" }))
      .filter((d) => d.amount !== 0),
    rows: folder.rows.map((r) => ({
      seq: num(r.seq) ?? 0,
      date: text(r.date, 10),
      merchant: text(r.merchant),
      account: text(r.account, 20),
      memo: text(r.memo, 300),
      payment: text(r.payment, 20),
      total: num(r.total),
    })),
  };
}

function sameHash(a: string, b: string): boolean {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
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

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}
