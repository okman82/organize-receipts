import { useEffect, useState } from "react";
import { currentEngine, ENGINE_INFO, onEngineChange } from "../lib/engine";

/** Tells the user exactly where their receipts go: this device, plus their chosen AI only while recognizing. */
export function PrivacyNote() {
  const [engine, setEngine] = useState(currentEngine);
  useEffect(() => onEngineChange(() => setEngine(currentEngine())), []);

  const info = engine ? ENGINE_INFO[engine.provider] : null;
  const ai = info ? `${info.company} ${info.label}` : "설정한 AI";
  return (
    <p className="privacy-note">
      <LockIcon />
      <span>
        사진·정리표·PDF·엑셀과 API 키는 <strong>이 기기에만</strong> 저장됩니다. 인식할 때만 사진이 {ai}로 전송되고, 서버에는 남지
        않습니다.
        {engine?.provider === "gemini" && " (제미나이 무료 등급 키는 보낸 내용을 Google이 서비스 개선에 쓸 수 있습니다.)"}
        <span className="build">버전 {__BUILD__}</span>
      </span>
    </p>
  );
}

function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
