import { useEffect, useState } from "react";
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
};

/** "저장" + "공유" pair. Builds the file locally, then saves it or opens the OS share sheet. */
export function ExportButtons({ label, fileName, mimeType, disabled, build, block }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [ready, setReady] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const shareable = canShareFile(fileName, mimeType);

  // A prepared file goes stale as soon as the inputs change.
  useEffect(() => setReady(null), [build]);

  const run = async (mode: "save" | "share") => {
    setMessage(null);
    setBusy("만드는 중…");
    try {
      const file = await build((text) => setBusy(`만드는 중… ${text}`));
      if (mode === "save") return saveFile(file);
      await share(file);
    } catch (e) {
      setMessage(`${label} 파일을 만들지 못했습니다: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(null);
    }
  };

  const share = async (file: File) => {
    const result = await shareFiles([file], file.name);
    if (result === "needs-tap") {
      setReady(file);
      return;
    }
    setReady(null);
    if (result === "unsupported") {
      saveFile(file);
      setMessage("이 브라우저는 파일 공유를 지원하지 않아 저장했습니다.");
    }
  };

  return (
    <div className={block ? "export block" : "export"}>
      {ready ? (
        <button className="btn primary pulse" onClick={() => void share(ready)}>
          준비 완료 · 눌러서 공유
        </button>
      ) : (
        <>
          <button className={shareable ? "btn" : "btn primary"} disabled={disabled || busy !== null} onClick={() => void run("save")}>
            {busy ?? `${label} 저장`}
          </button>
          {shareable && (
            <button className="btn primary" disabled={disabled || busy !== null} onClick={() => void run("share")}>
              <ShareIcon /> 공유
            </button>
          )}
        </>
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
