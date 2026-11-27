import type { SharedFolder } from "../../shared/receipt";
import { accountOf, summaryLine } from "./expense";
import { API_BASE, isNativeApp } from "./platform";
import { folderBalance, type Folder, type Receipt } from "./store";

/** Where viewers open shared folders; the installed app links to the website. */
const SITE = isNativeApp ? "https://organize-receipts.vercel.app" : location.origin;

export const shareUrl = (id: string) => `${SITE}/s/${id}`;

/** What a viewer sees of the folder: each receipt's 지출결의서 line. No photos leave the device. */
export function sharedContent(folder: Folder, receipts: Receipt[]): Omit<SharedFolder, "updatedAt"> {
  return {
    name: folder.name,
    balance: folderBalance(folder),
    startBalance: folder.balance ?? null,
    deposits: [...(folder.deposits ?? [])]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(({ date, amount, memo }) => ({ date, amount, memo })),
    rows: receipts
      .filter((r) => r.folderId === folder.id && r.data)
      .sort((a, b) => a.seq - b.seq)
      .map((r) => ({
        seq: r.seq,
        date: r.data!.date,
        merchant: r.data!.merchant,
        account: accountOf(r),
        memo: summaryLine(r) || null,
        payment: r.data!.payment,
        total: r.data!.total,
      })),
  };
}

/** A new random owner key, kept only on this device (the server stores its hash). */
export function newOwnerKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Publishes (or updates) the folder's share; returns its id. */
export async function publishFolder(content: Omit<SharedFolder, "updatedAt">, share: { id?: string; ownerKey: string }): Promise<string> {
  const res = await call("POST", { ...share, folder: content });
  return (res as { id: string }).id;
}

/** Ends the share: the server deletes the folder's copy. */
export async function unpublishFolder(share: { id: string; ownerKey: string }): Promise<void> {
  await call("DELETE", share);
}

/** For the viewer page. */
export async function loadShared(id: string): Promise<SharedFolder> {
  const res = await fetch(`${API_BASE}/api/share?id=${encodeURIComponent(id)}`, { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as SharedFolder & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `공유 내용을 불러오지 못했습니다 (${res.status})`);
  return body;
}

async function call(method: "POST" | "DELETE", body: object): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/share`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error("공유 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `공유 서버 오류 (${res.status})`);
  return data;
}
