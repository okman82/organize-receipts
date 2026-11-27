import { del, get, set } from "idb-keyval";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReceiptData } from "../../shared/receipt";
import type { Quad } from "./crop";
import type { Expense } from "./expense";

export type ReceiptStatus = "new" | "extracting" | "done" | "error";

/** Money added to a folder's 잔고, with when and why. */
export type Deposit = { id: string; date: string; amount: number; memo: string };

export type Folder = {
  id: string;
  name: string;
  createdAt: number;
  /** 처음 잔고: the starting money for this folder (more is added as deposits). */
  balance?: number;
  /** Money added later (금액 추가), each with a date and details. */
  deposits?: Deposit[];
  /** Set while the folder is shared read-only; ownerKey proves this device may update or end the share. */
  share?: { id: string; ownerKey: string };
};

export type Receipt = {
  id: string;
  folderId: string;
  /** Display number (#1, #2, …) within its folder, shared by the list, the sheet and the PDF captions. */
  seq: number;
  createdAt: number;
  width: number;
  height: number;
  status: ReceiptStatus;
  error?: string;
  data?: ReceiptData;
  memo?: string;
  /** 지출결의서 details typed in by the user; kept apart from `data` so re-recognition doesn't wipe them. */
  expense?: Expense;
  /** Receipt corners within the stored original photo; absent when the photo was never cropped. */
  crop?: Quad;
  /** Clockwise degrees applied on top of the crop (0/90/180/270). */
  rotation?: number;
  /** Typed in by hand with no photo (blob is empty, url ""); left out of the photo PDF. */
  manual?: boolean;
  /** Set while a temporary failure waits to be retried automatically. */
  retry?: { attempts: number; next: number };
};

export type ReceiptWithImage = Receipt & { blob: Blob; url: string };
export type NewImage = { blob: Blob; width: number; height: number; original?: Blob | null; crop?: Quad | null };

const META_KEY = "receipts:v1";
const FOLDERS_KEY = "folders:v1";
const ACTIVE_FOLDER_KEY = "activeFolder";
const imgKey = (id: string) => `receipt-img:${id}`;
const origKey = (id: string) => `receipt-orig:${id}`;

/** 잔고 = 처음 잔고 + every 금액 추가; null when the folder has neither (no balance shown). */
export function folderBalance(f: Folder): number | null {
  if (f.balance == null && !f.deposits?.length) return null;
  return (f.balance ?? 0) + (f.deposits ?? []).reduce((s, d) => s + d.amount, 0);
}

/** "2026년 10월분" for the month containing `date`. */
export function monthFolderName(date: Date): string {
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월분`;
}

/**
 * Folders and receipts persisted in IndexedDB on this device, so photos survive a reload (or the phone
 * killing the tab). Metadata lives under one key each; every image blob under its own key so edits
 * don't rewrite photos.
 */
export function useReceipts() {
  const [receipts, setReceipts] = useState<ReceiptWithImage[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string>("");
  const [loaded, setLoaded] = useState(false);
  const latest = useRef(receipts);
  latest.current = receipts;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const savedFolders = (await get<Folder[]>(FOLDERS_KEY)) ?? [];
      const savedMeta = (await get<Receipt[]>(META_KEY)) ?? [];
      // Receipts saved before folders existed need a home; otherwise start with no folders and let the user make one.
      if (savedFolders.length === 0 && savedMeta.length > 0)
        savedFolders.push({ id: newId(), name: monthFolderName(new Date()), createdAt: Date.now() });
      const fallbackFolder = savedFolders[0]?.id ?? "";
      const known = new Set(savedFolders.map((f) => f.id));

      const meta = savedMeta.map((r): Receipt => ({
        ...r,
        // Receipts saved before folders existed go into the first folder.
        folderId: r.folderId && known.has(r.folderId) ? r.folderId : fallbackFolder,
        // A recognition cut off by a reload or closed app is retried automatically right away.
        ...(r.status === "extracting"
          ? { status: "error" as const, error: "중단되어 다시 시도합니다", retry: { attempts: r.retry?.attempts ?? 0, next: 0 } }
          : {}),
      }));
      const withImages = await Promise.all(
        meta.map(async (r) => {
          if (r.manual) return { ...r, blob: new Blob(), url: "" };
          const blob = await get<Blob>(imgKey(r.id));
          return blob ? { ...r, blob, url: URL.createObjectURL(blob) } : null;
        }),
      );
      if (cancelled) return;
      const stored = readActiveFolder();
      setFolders(savedFolders);
      setActiveFolderId(stored && known.has(stored) ? stored : (savedFolders.at(-1)?.id ?? ""));
      setReceipts(withImages.filter((r): r is ReceiptWithImage => r !== null));
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const meta: Receipt[] = receipts.map(({ blob: _b, url: _u, ...r }) => r);
    void set(META_KEY, meta);
  }, [receipts, loaded]);

  useEffect(() => {
    if (loaded) void set(FOLDERS_KEY, folders);
  }, [folders, loaded]);

  useEffect(() => {
    if (loaded) writeActiveFolder(activeFolderId);
  }, [activeFolderId, loaded]);

  const nextSeq = (folderId: string) =>
    latest.current.filter((r) => r.folderId === folderId).reduce((m, r) => Math.max(m, r.seq), 0) + 1;

  const add = useCallback(async (images: NewImage[], folderId: string) => {
    let seq = nextSeq(folderId) - 1;
    const added: ReceiptWithImage[] = [];
    for (const img of images) {
      const id = newId();
      await set(imgKey(id), img.blob);
      if (img.original) await set(origKey(id), img.original);
      added.push({
        id,
        folderId,
        seq: ++seq,
        createdAt: Date.now(),
        width: img.width,
        height: img.height,
        status: "new",
        crop: img.crop ?? undefined,
        rotation: 0,
        blob: img.blob,
        url: URL.createObjectURL(img.blob),
      });
    }
    setReceipts((prev) => [...prev, ...added]);
    return added;
  }, []);

  /** A receipt typed in by hand, with no photo; returns its id so the detail screen can open it. */
  const addManual = useCallback((folderId: string, data: ReceiptData) => {
    const id = newId();
    const receipt: ReceiptWithImage = {
      id,
      folderId,
      seq: nextSeq(folderId),
      createdAt: Date.now(),
      width: 0,
      height: 0,
      status: "done",
      manual: true,
      data,
      blob: new Blob(),
      url: "",
    };
    setReceipts((prev) => [...prev, receipt]);
    return id;
  }, []);

  const update = useCallback((id: string, patch: Partial<Receipt>) => {
    setReceipts((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }, []);

  /** Swaps the displayed image (after a rotate or re-crop); `original` is stored when given. */
  const replaceImage = useCallback(
    async (id: string, img: { blob: Blob; width: number; height: number }, patch: Partial<Receipt> = {}, original?: Blob) => {
      await set(imgKey(id), img.blob);
      if (original) await set(origKey(id), original);
      setReceipts((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          URL.revokeObjectURL(r.url);
          return { ...r, ...patch, ...img, url: URL.createObjectURL(img.blob) };
        }),
      );
    },
    [],
  );

  const getOriginal = useCallback((id: string) => get<Blob>(origKey(id)), []);

  const remove = useCallback(async (ids: string[]) => {
    const drop = new Set(ids);
    for (const r of latest.current) {
      if (drop.has(r.id)) {
        URL.revokeObjectURL(r.url);
        await del(imgKey(r.id));
        await del(origKey(r.id));
      }
    }
    setReceipts((prev) => prev.filter((r) => !drop.has(r.id)));
  }, []);

  /** Moves one or more receipts to the end of another folder, numbered in their current order. */
  const moveToFolder = useCallback((ids: string | string[], folderId: string) => {
    const moving = new Set(typeof ids === "string" ? [ids] : ids);
    const order = latest.current
      .filter((r) => moving.has(r.id) && r.folderId !== folderId)
      .sort((a, b) => a.createdAt - b.createdAt || a.seq - b.seq);
    const first = nextSeq(folderId);
    const seqs = new Map(order.map((r, i) => [r.id, first + i]));
    setReceipts((prev) => prev.map((r) => (seqs.has(r.id) ? { ...r, folderId, seq: seqs.get(r.id)! } : r)));
  }, []);

  /** Opens the new folder unless `stay` is set (e.g. when it's only a destination for moved receipts). */
  const createFolder = useCallback((name: string, { stay = false, balance }: { stay?: boolean; balance?: number } = {}) => {
    const folder: Folder = { id: newId(), name: name.trim(), createdAt: Date.now(), ...(balance != null ? { balance } : {}) };
    setFolders((prev) => [...prev, folder]);
    if (!stay) setActiveFolderId(folder.id);
    return folder;
  }, []);

  const renameFolder = useCallback((id: string, name: string) => {
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name: name.trim() } : f)));
  }, []);

  /** 금액 추가: records money added to the folder's 잔고. */
  const addDeposit = useCallback((folderId: string, deposit: Omit<Deposit, "id">) => {
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, deposits: [...(f.deposits ?? []), { ...deposit, id: newId() }] } : f)),
    );
  }, []);

  const removeDeposit = useCallback((folderId: string, depositId: string) => {
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, deposits: (f.deposits ?? []).filter((d) => d.id !== depositId) } : f)),
    );
  }, []);

  /** Starts (or, with null, ends) a folder's read-only share. */
  const setFolderShare = useCallback((id: string, share: Folder["share"] | null) => {
    setFolders((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        const { share: _old, ...rest } = f;
        return share ? { ...rest, share } : rest;
      }),
    );
  }, []);

  /** Sets or clears (null) a folder's 잔고. */
  const setFolderBalance = useCallback((id: string, balance: number | null) => {
    setFolders((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        const { balance: _old, ...rest } = f;
        return balance == null ? rest : { ...rest, balance };
      }),
    );
  }, []);

  /** Deletes a folder and every receipt in it. Deleting the last folder leaves none until the user makes one. */
  const removeFolder = useCallback(
    async (id: string) => {
      await remove(latest.current.filter((r) => r.folderId === id).map((r) => r.id));
      setFolders((prev) => {
        const rest = prev.filter((f) => f.id !== id);
        setActiveFolderId((active) => (active === id ? (rest.at(-1)?.id ?? "") : active));
        return rest;
      });
    },
    [remove],
  );

  return {
    receipts,
    folders,
    activeFolderId,
    setActiveFolder: setActiveFolderId,
    loaded,
    add,
    addManual,
    update,
    replaceImage,
    getOriginal,
    remove,
    moveToFolder,
    createFolder,
    renameFolder,
    setFolderBalance,
    setFolderShare,
    addDeposit,
    removeDeposit,
    removeFolder,
  };
}

export type ReceiptStore = ReturnType<typeof useReceipts>;

function readActiveFolder(): string | null {
  try {
    return localStorage.getItem(ACTIVE_FOLDER_KEY);
  } catch {
    return null;
  }
}

function writeActiveFolder(id: string): void {
  try {
    localStorage.setItem(ACTIVE_FOLDER_KEY, id);
  } catch {
    /* private mode: the choice just isn't remembered */
  }
}

/**
 * crypto.randomUUID() only exists on HTTPS/localhost, and phones reach the dev server over plain
 * http://192.168.x.x — getRandomValues works everywhere.
 */
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
