import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FolderSheet } from "./components/FolderSheet";
import { Intro } from "./components/Intro";
import { ShareIcon } from "./components/ExportButtons";
import { Credit } from "./components/Credit";
import { ExportSheet } from "./components/ExportSheet";
import { Ledger } from "./components/Ledger";
import { ReceiptDetail } from "./components/ReceiptDetail";
import { ExtractFailure, extractReceipt, runPool } from "./lib/api";
import { quadFromCorners } from "./lib/crop";
import { processPhoto, renderCrop, rotateImage, withTimeout } from "./lib/image";
import { useBackClose } from "./lib/backStack";
import { shareApp } from "./lib/share";
import { useReceipts, type ReceiptWithImage } from "./lib/store";
import { findIssues } from "./lib/validate";

const AUTO_EXTRACT_KEY = "autoExtract";
const AUTO_CROP_KEY = "autoCrop";
const INTRO_SEEN_KEY = "introSeen";
// Two at a time keeps the free Gemini tier (a few requests per minute) from throttling bursts.
const CONCURRENCY = 2;
const PROCESS_TIMEOUT_MS = 30_000;
/** Waits between automatic retries of a temporarily failed recognition; one entry per attempt. */
const AUTO_RETRY_DELAYS_MS = [60_000, 120_000, 300_000, 600_000, 1_800_000];
const RETRY_CHECK_MS = 15_000;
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
  const [detailId, setDetailId] = useState<string | null>(null);
  // Photos waiting to be cropped and saved; capture stays available while they are.
  const [queued, setQueued] = useState(0);
  const queue = useRef<{ file: File; folderId: string }[]>([]);
  const draining = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [autoExtract, setAutoExtract] = useState(() => readFlag(AUTO_EXTRACT_KEY, true));
  const [autoCrop, setAutoCrop] = useState(() => readFlag(AUTO_CROP_KEY, true));
  const [foldersOpen, setFoldersOpen] = useState<false | "list" | "new">(false);
  const [exportOpen, setExportOpen] = useState(false);
  // The intro plays once per browser session.
  const [showIntro, setShowIntro] = useState(() => !readSession(INTRO_SEEN_KEY));
  const cameraInput = useRef<HTMLInputElement>(null);
  // Continuous shooting: photos taken since the camera was first opened; null when not shooting.
  const [burst, setBurst] = useState<number | null>(null);
  // Back while shooting in a row ends continuous shooting instead of leaving the app.
  useBackClose(Boolean(burst), () => setBurst(null));

  const openCamera = () => {
    if (!folder) return setFoldersOpen("new");
    setBurst((n) => n ?? 0);
    cameraInput.current?.click();
  };

  // Backing out of the camera without a photo ends continuous shooting.
  useEffect(() => {
    const input = cameraInput.current;
    const onCancel = () => setBurst(null);
    input?.addEventListener("cancel", onCancel);
    return () => input?.removeEventListener("cancel", onCancel);
  }, []);
  const galleryInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  const issues = useMemo(() => findIssues(receipts), [receipts]);

  // Latest toggle values for the queue worker, which outlives the render that started it.
  const settings = useRef({ autoCrop, autoExtract });
  settings.current = { autoCrop, autoExtract };

  const extract = useCallback(
    (targets: ReceiptWithImage[]) => {
      // Mark the whole batch up front so queued receipts can't be submitted twice.
      for (const r of targets) update(r.id, { status: "extracting", error: undefined });
      return runPool(targets, CONCURRENCY, async (r) => {
        const attempts = r.retry?.attempts ?? 0;
        if (!navigator.onLine) {
          // Waiting for a connection doesn't use up a retry; the "online" event sends it.
          update(r.id, { status: "error", error: "인터넷 연결이 없습니다 · 연결되면 자동으로 다시 시도", retry: { attempts, next: Date.now() } });
          return;
        }
        try {
          const data = await extractReceipt(r.blob, (attempt) =>
            update(r.id, { error: `잠시 후 다시 시도 중 (${attempt}회)` }),
          );
          // The AI also reports where the receipt is and which way its text faces: crop it out of the
          // photo and turn it upright. A photo already cropped (locally or by hand) is only rotated.
          const turn = Number(data.rotation ?? "0");
          const quad = settings.current.autoCrop && !r.crop ? quadFromCorners(data.corners) : null;
          if (quad) {
            const flat = await renderCrop(r.blob, quad, turn);
            // The sent photo becomes the original; any earlier manual rotation is baked into it.
            await replaceImage(r.id, flat, { crop: quad, rotation: turn }, r.blob);
          } else if (turn) {
            const upright = await rotateImage(r.blob, turn);
            await replaceImage(r.id, upright, { rotation: ((r.rotation ?? 0) + turn) % 360 });
          }
          update(r.id, { status: "done", data: { ...data, rotation: "0", corners: [] }, error: undefined, retry: undefined });
        } catch (e) {
          const message = (e instanceof Error ? e.message : String(e)).replace(/[.\s]+$/, "");
          // Temporary problems (offline, rate limit, provider down) go back in line for a later try.
          if (e instanceof ExtractFailure && e.retryable && attempts < AUTO_RETRY_DELAYS_MS.length) {
            const next = Date.now() + AUTO_RETRY_DELAYS_MS[attempts];
            update(r.id, { status: "error", error: `${message} · ${retryLabel(next)}`, retry: { attempts: attempts + 1, next } });
          } else {
            update(r.id, { status: "error", error: message, retry: undefined });
          }
        }
      });
    },
    [update, replaceImage],
  );

  // Retries waiting receipts when their time comes, when the connection returns, and when the app
  // comes back to the foreground. Covers every folder, not just the one on screen.
  const latestReceipts = useRef(library.receipts);
  latestReceipts.current = library.receipts;
  useEffect(() => {
    if (!library.loaded) return;
    const runDue = (all: boolean) => {
      if (!navigator.onLine) return;
      const now = Date.now();
      const due = latestReceipts.current.filter((r) => r.status === "error" && r.retry && (all || r.retry.next <= now));
      if (due.length) void extract(due);
    };
    const onFocus = () => document.visibilityState === "visible" && runDue(false);
    const onOnline = () => runDue(true);
    runDue(false);
    const timer = setInterval(() => runDue(false), RETRY_CHECK_MS);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [library.loaded, extract]);

  const onFiles = (files: FileList | File[] | null) => {
    if (!files?.length || !activeFolderId) return;
    // Some Android galleries report an empty MIME type, so fall back to the extension.
    const list = [...files].filter((f) => f.type.startsWith("image/") || IMAGE_EXT.test(f.name));
    if (list.length === 0) return setNotice("사진 파일만 올릴 수 있습니다.");
    queue.current.push(...list.map((file) => ({ file, folderId: activeFolderId })));
    setQueued((n) => n + list.length);
    void drain();
  };

  /** Crops and saves queued photos one by one, so a photo taken mid-processing is never lost. */
  const drain = async () => {
    if (draining.current) return;
    draining.current = true;
    const failures: string[] = [];
    try {
      for (let job = queue.current.shift(); job; job = queue.current.shift()) {
        try {
          const img = await withTimeout(
            // With AI recognition on, the AI finds the receipt (reliable on white backgrounds); the
            // brightness-based crop is only the offline fallback.
            processPhoto(job.file, settings.current.autoCrop && !settings.current.autoExtract),
            PROCESS_TIMEOUT_MS,
            "사진 처리 시간이 너무 오래 걸립니다.",
          );
          const added = await withTimeout(
            add([img], job.folderId),
            PROCESS_TIMEOUT_MS,
            "기기 저장소에 저장하지 못했습니다 (사생활 보호 모드인지 확인하세요).",
          );
          if (settings.current.autoExtract) void extract(added);
        } catch (e) {
          failures.push(e instanceof Error ? e.message : String(e));
        } finally {
          setQueued((n) => n - 1);
        }
      }
    } finally {
      draining.current = false;
    }
    if (failures.length) setNotice(`${failures.length}장을 추가하지 못했습니다: ${[...new Set(failures)].join(" / ")}`);
  };

  const onShareApp = async () => {
    const result = await shareApp();
    if (result === "copied") setNotice("앱 주소를 복사했습니다. 원하는 곳에 붙여 넣어 보내세요.");
    if (result === "failed") setNotice("공유하지 못했습니다. 주소: organize-receipts.web.app");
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
      {showIntro && (
        <Intro
          onDone={() => {
            setShowIntro(false);
            writeSession(INTRO_SEEN_KEY);
          }}
        />
      )}
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            ₩
          </span>
          <h1>영수증 정리</h1>
          <button className="icon-btn app-share" onClick={() => void onShareApp()} aria-label="앱 공유">
            <ShareIcon />
          </button>
        </div>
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
              촬영한 영수증과 PDF·엑셀이 폴더별로 정리됩니다.
            </p>
            <button className="btn primary big no-folder-btn" onClick={() => setFoldersOpen("new")}>
              새 폴더 만들기
            </button>
            <Credit />
          </div>
        ) : (
          <Ledger
            store={store}
            folder={folder}
            issues={issues}
            autoExtract={autoExtract}
            onToggleAuto={toggleAuto}
            autoCrop={autoCrop}
            onToggleCrop={toggleCrop}
            onExtract={extract}
            onOpen={setDetailId}
            onOpenFolders={() => setFoldersOpen("list")}
            onNewFolder={() => setFoldersOpen("new")}
          />
        )}
      </main>

      {notice && (
        <div className="toast" role="alert" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}

      <div className="capture-bar">
        {burst ? (
          <>
            <button className="btn primary big" onClick={openCamera}>
              <CameraIcon /> 다음 영수증 찍기 · {burst}장
            </button>
            <button className="btn big" onClick={() => setBurst(null)}>
              끝내기
            </button>
          </>
        ) : (
          <>
            <button className="btn primary big" onClick={openCamera}>
              <CameraIcon /> {queued > 0 ? `촬영 (처리 중 ${queued}장)` : "영수증 촬영"}
            </button>
            <button className="btn big" onClick={() => (folder ? galleryInput.current?.click() : setFoldersOpen("new"))}>
              갤러리
            </button>
            <button className="btn big" onClick={() => (folder ? setExportOpen(true) : setFoldersOpen("new"))}>
              내보내기
            </button>
          </>
        )}
        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            const count = e.target.files?.length ?? 0;
            onFiles(e.target.files);
            e.target.value = "";
            if (!count) return setBurst(null);
            setBurst((n) => (n ?? 0) + count);
            // Reopen the camera right away when the browser still counts this as part of the user's tap;
            // otherwise the "다음 영수증 찍기" button does it in one tap.
            if ((navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive)
              cameraInput.current?.click();
          }}
        />
        <input
          ref={galleryInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            onFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {exportOpen && folder && (
        <ExportSheet receipts={receipts} folderName={folder.name} onClose={() => setExportOpen(false)} />
      )}
      {foldersOpen && <FolderSheet store={library} startNew={foldersOpen === "new"} onClose={() => setFoldersOpen(false)} />}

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

function readSession(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeSession(key: string): void {
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    /* storage unavailable: the intro may show again on reload */
  }
}

function retryLabel(at: number): string {
  const minutes = Math.round((at - Date.now()) / 60_000);
  return minutes <= 1 ? "1분 뒤 자동으로 다시 시도" : `${minutes}분 뒤 자동으로 다시 시도`;
}
