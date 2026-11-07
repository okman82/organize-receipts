import { useEffect, useRef, useState } from "react";
import { canShareFile, saveFile, shareFiles } from "../lib/share";

type Props = {
  /** What the file is, e.g. "PDF" or "엑셀". */
  label: string;
  /** Sample name/type used to ask the browser whether sharing this kind of file is possible. */
  fileName: string;
  mimeType: string;
  disabled?: boolean;
  /** Builds the file on this device. `onProgress` may report text such as "3/10". */
  build: (onProgress: (text: string) => void) => Promise<File>;
  block?: boolean;
  /** Shared instead when the phone refuses this file type (the 정리표 PDF for Excel). Built ahead of time
   * like the main file. Once refused, this phone shares the stand-in straight away. */
  alternate?: { label: string; build: () => Promise<File> };
  /** Called after the file is saved to the device (e.g. to explain how to send it on). */
  onSaved?: (file: File) => void;
};

/** Settle time before rebuilding after the inputs change (e.g. while PDF options are being tapped). */
const PREPARE_DELAY_MS = 400;

/**
 * "저장" + "공유" pair. The file is built ahead of time whenever its inputs change, so a tap on 공유 can
 * open the share sheet immediately — mobile browsers refuse to share once a few seconds pass after a tap.
 */
export function ExportButtons({ label, fileName, mimeType, disabled, build, block, alternate, onSaved }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [standIn, setStandIn] = useState<File | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [retryTap, setRetryTap] = useState(false);
  // After a refusal, the next tap shares the stand-in (the first tap may have used up the browser's permission).
  const [retryAlternate, setRetryAlternate] = useState(false);
  const shareable = canShareFile(fileName, mimeType);
  const generation = useRef(0);

  // The stand-in is prepared alongside, so falling back to it also happens inside the tap.
  const buildAlternate = alternate?.build;
  useEffect(() => {
    setStandIn(null);
    if (disabled || !buildAlternate) return;
    let current = true;
    const timer = setTimeout(() => {
      buildAlternate()
        .then((f) => current && setStandIn(f))
        .catch(() => undefined);
    }, PREPARE_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [buildAlternate, disabled]);

  useEffect(() => {
    setFile(null);
    setRetryTap(false);
    if (disabled) return;
    const id = ++generation.current;
    setProgress("준비 중…");
    const timer = setTimeout(() => {
      build((text) => id === generation.current && setProgress(`준비 중… ${text}`))
        .then((f) => {
          if (id !== generation.current) return;
          setFile(f);
          setMessage(null);
        })
        .catch((e) => id === generation.current && setMessage(`${label} 파일을 만들지 못했습니다: ${e instanceof Error ? e.message : e}`))
        .finally(() => id === generation.current && setProgress(null));
    }, PREPARE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [build, disabled, label]);

  const share = async () => {
    if (!file) return;
    setMessage(null);
    if (alternate && (retryAlternate || readFlag(refusedKey(label)))) return shareAlternate();
    // No awaits before this call: it must run while the tap still counts.
    const result = await shareFiles([file]);
    setRetryTap(result === "needs-tap");
    if (result === "refused" && alternate) {
      writeFlag(refusedKey(label));
      await shareAlternate();
    } else if (result === "refused" || result === "unsupported") {
      void saveFile(file);
      setMessage(`이 폰은 ${label} 파일을 공유할 수 없어 기기에 저장했습니다.`);
    } else if (typeof result === "object") {
      void saveFile(file);
      setMessage(`공유하지 못해 기기에 저장했습니다 (${result.error}).`);
    }
  };

  /** Shares the stand-in (CSV for Excel), explaining why the original isn't the one being sent. */
  const shareAlternate = async () => {
    if (!alternate) return;
    if (!standIn) return setMessage(`${alternate.label}를 준비하는 중입니다. 잠시 후 다시 눌러 주세요.`);
    const stand = standIn;
    const result = await shareFiles([stand]);
    setRetryAlternate(result === "needs-tap");
    if (result === "needs-tap") {
      setMessage(`이 폰은 ${label} 파일 공유를 막아 두어 ${alternate.label}로 보냅니다. 공유를 한 번 더 눌러 주세요.`);
    } else if (result === "shared" || result === "cancelled") {
      setMessage(`이 폰은 ${label} 파일 공유를 막아 두어 ${alternate.label}로 보냈습니다. ${label} 파일은 "${label} 저장"으로 받을 수 있습니다.`);
    } else {
      void saveFile(stand);
      setMessage(`공유가 막혀 있어 ${alternate.label} 파일을 기기에 저장했습니다.`);
    }
  };

  const save = async () => {
    if (!file) return;
    setMessage(null);
    const result = await saveFile(file);
    // The browser shows its own download notice; the app has none, so say where the file went.
    if (result === "saved") setMessage(`휴대폰의 문서(Documents) 폴더에 저장했습니다: ${file.name}`);
    onSaved?.(file);
  };

  const ready = Boolean(file) && !disabled;
  return (
    <div className={block ? "export block" : "export"}>
      <button className={shareable ? "btn" : "btn primary"} disabled={!ready} onClick={() => void save()}>
        {progress && !disabled ? progress : `${label} 저장`}
      </button>
      {shareable && (
        <button className={retryTap || retryAlternate ? "btn primary pulse" : "btn primary"} disabled={!ready} onClick={() => void share()}>
          <ShareIcon /> {retryTap || retryAlternate ? "한 번 더 눌러 공유" : "공유"}
        </button>
      )}
      {message && <p className="export-msg">{message}</p>}
    </div>
  );
}

export function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="M12 3v12M7 8l5-5 5 5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" strokeLinecap="round" />
    </svg>
  );
}

const refusedKey = (label: string) => `shareRefused:${label}`;

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    /* not remembered: the next share tries the original file again first */
  }
}
