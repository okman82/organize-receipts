import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FolderSheet } from "./components/FolderSheet";
import { PdfTab } from "./components/PdfTab";
import { PhotosTab } from "./components/PhotosTab";
import { ReceiptDetail } from "./components/ReceiptDetail";
import { SheetTab } from "./components/SheetTab";
import { extractReceipt, runPool } from "./lib/api";
import { processPhoto, rotateImage, withTimeout } from "./lib/image";
import { useReceipts, type ReceiptWithImage } from "./lib/store";
import { findIssues } from "./lib/validate";

type Tab = "photos" | "sheet" | "pdf";

const TABS: { id: Tab; label: string }[] = [
  { id: "photos", label: "사진" },
  { id: "sheet", label: "정리표" },
  { id: "pdf", label: "PDF" },
];

const AUTO_EXTRACT_KEY = "autoExtract";
const AUTO_CROP_KEY = "autoCrop";
const CONCURRENCY = 3;
const PROCESS_TIMEOUT_MS = 30_000;
const IMAGE_EXT = /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i;

export default function App() {
  const library = useReceipts();
  const { add, update, replaceImage, folders, activeFolderId } = library;
  const folder = folders.find((f) => f.id === activeFolderId);
  const receipts = useMemo(
    () => library.receipts.filter((r) => r.folderId === activeFolderId),
    [library.receipts, activeFolderId],
  );
  // Tabs only ever see the active folder's receipts.
  const store = { ...library, receipts };
  const [tab, setTab] = useState<Tab>("photos");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [autoExtract, setAutoExtract] = useState(() => readFlag(AUTO_EXTRACT_KEY, true));
  const [autoCrop, setAutoCrop] = useState(() => readFlag(AUTO_CROP_KEY, true));
  const [foldersOpen, setFoldersOpen] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  const issues = useMemo(() => findIssues(receipts), [receipts]);
  const extracting = receipts.filter((r) => r.status === "extracting").length;

  const extract = useCallback(
    (targets: ReceiptWithImage[]) => {
      // Mark the whole batch up front so queued receipts can't be submitted twice.
      for (const r of targets) update(r.id, { status: "extracting", error: undefined });
      return runPool(targets, CONCURRENCY, async (r) => {
        try {
          const data = await extractReceipt(r.blob);
          // The AI also reports which way the text faces; turn the photo upright.
          const turn = Number(data.rotation ?? "0");
          if (turn) {
            const upright = await rotateImage(r.blob, turn);
            await replaceImage(r.id, upright, { rotation: ((r.rotation ?? 0) + turn) % 360 });
          }
          update(r.id, { status: "done", data: { ...data, rotation: "0" } });
        } catch (e) {
          update(r.id, { status: "error", error: e instanceof Error ? e.message : String(e) });
        }
      });
    },
    [update, replaceImage],
  );

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    // Some Android galleries report an empty MIME type, so fall back to the extension.
    const list = [...files].filter((f) => f.type.startsWith("image/") || IMAGE_EXT.test(f.name));
    if (list.length === 0) return setNotice("사진 파일만 올릴 수 있습니다.");
    const targetFolder = activeFolderId;
    const images = [];
    const failures: string[] = [];
    try {
      for (const [i, f] of list.entries()) {
        setAdding(`${i + 1}/${list.length}`);
        try {
          images.push(await withTimeout(processPhoto(f, autoCrop), PROCESS_TIMEOUT_MS, "사진 처리 시간이 너무 오래 걸립니다."));
        } catch (e) {
          failures.push(e instanceof Error ? e.message : String(e));
        }
      }
      if (images.length) {
        const added = await withTimeout(add(images, targetFolder), PROCESS_TIMEOUT_MS, "기기 저장소에 저장하지 못했습니다 (사생활 보호 모드인지 확인하세요).");
        if (autoExtract) void extract(added);
      }
    } catch (e) {
      failures.push(e instanceof Error ? e.message : String(e));
    } finally {
      setAdding(null);
    }
    if (failures.length) setNotice(`${failures.length}장을 추가하지 못했습니다: ${[...new Set(failures)].join(" / ")}`);
  };

  const toggleAuto = (on: boolean) => {
    setAutoExtract(on);
    writeFlag(AUTO_EXTRACT_KEY, on);
  };

  const toggleCrop = (on: boolean) => {
    setAutoCrop(on);
    writeFlag(AUTO_CROP_KEY, on);
  };

  const detail = library.receipts.find((r) => r.id === detailId);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            ₩
          </span>
          <div className="brand-text">
            <h1>영수증 정리</h1>
            <button className="folder-chip" onClick={() => setFoldersOpen(true)} disabled={!library.loaded}>
              <FolderIcon />
              <span className="folder-chip-name">{folder?.name ?? (library.loaded ? "폴더 없음" : "…")}</span>
              <span className="folder-chip-meta">
                {receipts.length}장
                {extracting > 0 && <> · 인식 중 {extracting}</>}
                {issues.size > 0 && <> · 확인 {issues.size}</>}
              </span>
              <span aria-hidden>▾</span>
            </button>
          </div>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? "tab active" : "tab"}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="content">
        {!store.loaded ? (
          <p className="empty">불러오는 중…</p>
        ) : !folder ? (
          <div className="empty-state">
            <h2>폴더를 만들어 주세요</h2>
            <p>
              "2026년 10월분"처럼 폴더를 만들면
              <br />
              촬영·정리표·PDF·엑셀이 폴더별로 정리됩니다.
            </p>
            <button className="btn primary big no-folder-btn" onClick={() => setFoldersOpen(true)}>
              새 폴더 만들기
            </button>
          </div>
        ) : tab === "photos" ? (
          <PhotosTab
            store={store}
            issues={issues}
            autoExtract={autoExtract}
            onToggleAuto={toggleAuto}
            autoCrop={autoCrop}
            onToggleCrop={toggleCrop}
            onExtract={extract}
            onOpen={setDetailId}
          />
        ) : tab === "sheet" ? (
          <SheetTab store={store} issues={issues} folderName={folder?.name ?? ""} onOpen={setDetailId} />
        ) : (
          <PdfTab receipts={receipts} folderName={folder?.name ?? ""} />
        )}
      </main>

      {notice && (
        <div className="toast" role="alert" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}

      <div className="capture-bar">
        <button className="btn primary big" onClick={() => (folder ? cameraInput.current?.click() : setFoldersOpen(true))} disabled={adding !== null}>
          <CameraIcon /> {adding !== null ? `사진 처리 중… ${adding}` : "영수증 촬영"}
        </button>
        <button className="btn big" onClick={() => (folder ? galleryInput.current?.click() : setFoldersOpen(true))} disabled={adding !== null}>
          갤러리
        </button>
        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void onFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={galleryInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void onFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {foldersOpen && <FolderSheet store={library} onClose={() => setFoldersOpen(false)} />}

      {detail && (
        <ReceiptDetail
          receipt={detail}
          issues={issues.get(detail.id) ?? []}
          store={store}
          onExtract={() => extract([detail])}
          onClose={() => setDetailId(null)}
        />
      )}
    </div>
  );
}

function FolderIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" strokeLinejoin="round" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" strokeLinejoin="round" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}

function writeFlag(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    /* storage unavailable (private mode) — the toggle still works for this session */
  }
}
