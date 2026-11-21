import { APK_URL, isNativeApp } from "../lib/platform";

const AUTHOR = "옥경만";
const EMAIL = "ogasa@naver.com";

export function Credit() {
  return (
    <>
      {/* On the website only: the installed app can also share Excel files to KakaoTalk. */}
      {!isNativeApp && (
        <a className="apk-card" href={APK_URL} download>
          <span className="apk-icon" aria-hidden>
            <AndroidIcon />
          </span>
          <span className="apk-text">
            <strong>안드로이드 앱 받기 (APK)</strong>
            <span>앱에서는 엑셀 파일도 카카오톡으로 바로 공유됩니다. 설치할 때 "출처를 알 수 없는 앱"을 허용해 주세요.</span>
          </span>
          <span className="apk-arrow" aria-hidden>
            ↓
          </span>
        </a>
      )}
      <footer className="credit">
        만든 사람 {AUTHOR} · <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
      </footer>
    </>
  );
}

function AndroidIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M17.5 9.5H6.5a1 1 0 0 0-1 1V17a1.5 1.5 0 0 0 1.5 1.5h.5V21a1 1 0 0 0 2 0v-2.5h5V21a1 1 0 0 0 2 0v-2.5h.5A1.5 1.5 0 0 0 18.5 17v-6.5a1 1 0 0 0-1-1ZM3.5 9.5a1 1 0 0 0-1 1V15a1 1 0 0 0 2 0v-4.5a1 1 0 0 0-1-1Zm17 0a1 1 0 0 0-1 1V15a1 1 0 0 0 2 0v-4.5a1 1 0 0 0-1-1ZM15.6 4.6l1-1.7a.4.4 0 0 0-.7-.4l-1 1.7A6.6 6.6 0 0 0 12 3.6c-1 0-2 .2-2.9.6l-1-1.7a.4.4 0 1 0-.7.4l1 1.7A5.6 5.6 0 0 0 6.5 8.6h11a5.6 5.6 0 0 0-1.9-4ZM9.5 7a.6.6 0 1 1 0-1.2.6.6 0 0 1 0 1.2Zm5 0a.6.6 0 1 1 0-1.2.6.6 0 0 1 0 1.2Z" />
    </svg>
  );
}
