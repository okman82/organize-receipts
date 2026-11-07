/**
 * KakaoTalk can't receive an Excel file from a web page's share sheet, but it can attach a saved file.
 * Shown after 엑셀 저장: where the file went, the three taps in KakaoTalk, and a button that opens it.
 */
export function KakaoGuide({ fileName, onClose }: { fileName: string; onClose: () => void }) {
  return (
    <div className="kakao-guide" role="status">
      <p className="kakao-guide-title">
        저장했습니다: <strong>{fileName}</strong>
      </p>
      <ol>
        <li>카카오톡에서 보낼 채팅방을 엽니다.</li>
        <li>
          입력창 왼쪽 <b>＋</b> → <b>파일</b>을 누릅니다.
        </li>
        <li>
          <b>다운로드</b>(또는 최근 파일)에서 위 파일을 고릅니다.
        </li>
      </ol>
      <div className="kakao-guide-actions">
        <a className="btn kakao-open" href={kakaoLink()}>
          카카오톡 열기
        </a>
        <button className="btn ghost" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}

/** Android opens apps through an intent URL (falls back to the store if KakaoTalk isn't installed). */
function kakaoLink(): string {
  return /android/i.test(navigator.userAgent)
    ? "intent://launch#Intent;scheme=kakaotalk;package=com.kakao.talk;end"
    : "kakaotalk://launch";
}
