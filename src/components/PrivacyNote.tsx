import { useEffect, useState } from "react";
import { API_BASE } from "../lib/platform";

const PROVIDER_LABEL: Record<string, string> = { gemini: "Google 제미나이", claude: "Anthropic Claude" };

/** Tells the user exactly where their receipts go: this device, plus the AI only while recognizing. */
export function PrivacyNote() {
  const [provider, setProvider] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/api/info`)
      .then((r) => (r.ok ? r.json() : null))
      .then((info: { provider?: string } | null) => setProvider(info?.provider ?? null))
      .catch(() => setProvider(null));
  }, []);

  const ai = provider ? PROVIDER_LABEL[provider] ?? provider : "AI";
  return (
    <p className="privacy-note">
      <LockIcon />
      <span>
        사진·정리표·PDF·엑셀은 <strong>이 기기(브라우저)에만</strong> 저장됩니다. 인식할 때만 사진이 {ai}로 전송되고, 서버에는
        남지 않습니다.
        {provider === "gemini" && " (제미나이 무료 등급은 보낸 내용을 Google이 서비스 개선에 쓸 수 있습니다.)"}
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
