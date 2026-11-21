import { useCallback, useEffect, useMemo, useState } from "react";
import { useBackClose } from "../lib/backStack";
import { buildExcel, XLSX_MIME } from "../lib/excel";
import { buildSheetPdf } from "../lib/sheetPdf";
import { won } from "../lib/format";
import type { ReceiptWithImage } from "../lib/store";
import { ExportButtons } from "./ExportButtons";
import { isNativeApp } from "../lib/platform";
import { KakaoGuide } from "./KakaoGuide";
import { PdfTab } from "./PdfTab";

/** Android phones on the website: the installed app can share Excel files, so offer it there. */
// Served from GitHub (committed with each release), so every web host offers the same latest APK.
const APK_URL = "https://github.com/okman82/organize-receipts/raw/main/public/download/organize-receipts.apk";
const isAndroidWeb = !isNativeApp && /android/i.test(navigator.userAgent);

type Props = { receipts: ReceiptWithImage[]; folderName: string; onClose: () => void };

/** Excel and PDF for the current folder, built on this device, then saved or shared. */
export function ExportSheet({ receipts, folderName, onClose }: Props) {
  const [kind, setKind] = useState<"excel" | "pdf">("excel");
  const [savedExcel, setSavedExcel] = useState<string | null>(null);
  useBackClose(true, onClose);
  const withData = receipts.filter((r) => r.data);
  const total = withData.reduce((s, r) => s + (r.data!.total ?? 0), 0);
  const buildXlsx = useCallback(() => buildExcel(receipts, folderName), [receipts, folderName]);
  const buildTable = useCallback(() => buildSheetPdf(receipts, folderName), [receipts, folderName]);
  const tableAlternate = useMemo(() => ({ label: "정리표 PDF", build: buildTable }), [buildTable]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal export-sheet" role="dialog" aria-modal aria-label="내보내기" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>내보내기 · {folderName}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>
        <div className="export-body">
          <div className="segment export-kind" role="radiogroup" aria-label="파일 종류">
            <button role="radio" aria-checked={kind === "excel"} className={kind === "excel" ? "on" : ""} onClick={() => setKind("excel")}>
              엑셀
            </button>
            <button role="radio" aria-checked={kind === "pdf"} className={kind === "pdf" ? "on" : ""} onClick={() => setKind("pdf")}>
              PDF
            </button>
          </div>

          {kind === "excel" ? (
            <div className="export-excel">
              <p className="export-lead">
                정리된 영수증 {withData.length}장, 합계 {won(total)}원
                {withData.length < receipts.length && <> (인식 안 된 {receipts.length - withData.length}장 제외)</>}
              </p>
              <p className="hint">영수증, 품목, 분류별 요약 시트가 들어갑니다.</p>
              <ExportButtons
                label="엑셀"
                fileName="receipts.xlsx"
                mimeType={XLSX_MIME}
                disabled={withData.length === 0}
                build={buildXlsx}
                block
                alternate={tableAlternate}
                onSaved={(file) => setSavedExcel(file.name)}
              />
              {isNativeApp ? (
                <p className="hint">"공유"로 엑셀 파일을 카카오톡·메일에 바로 보낼 수 있습니다. "엑셀 저장"은 휴대폰의 문서(Documents) 폴더에 저장합니다.</p>
              ) : savedExcel ? (
                <KakaoGuide fileName={savedExcel} onClose={() => setSavedExcel(null)} />
              ) : (
                <p className="hint">
                  카카오톡으로 엑셀 파일을 보내려면 "엑셀 저장" 후 채팅방에서 ＋ → 파일로 첨부하세요. "공유"는 정리표를 PDF로 보냅니다.
                  {isAndroidWeb && (
                    <>
                      {" "}안드로이드 앱을 설치하면 엑셀도 공유로 바로 보낼 수 있습니다. <a href={APK_URL}>앱 받기</a>
                    </>
                  )}
                </p>
              )}
            </div>
          ) : receipts.length === 0 ? (
            <p className="empty">PDF로 만들 영수증이 없습니다.</p>
          ) : (
            <PdfTab receipts={receipts} folderName={folderName} />
          )}
        </div>
      </div>
    </div>
  );
}
