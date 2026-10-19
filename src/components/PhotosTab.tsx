import { rotateImage } from "../lib/image";
import { canShareFile, shareFiles } from "../lib/share";
import { won } from "../lib/format";
import type { ReceiptStore, ReceiptWithImage } from "../lib/store";
import { ShareIcon } from "./ExportButtons";
import { PrivacyNote } from "./PrivacyNote";
import { StatusBadge } from "./StatusBadge";

type Props = {
  store: ReceiptStore;
  issues: Map<string, string[]>;
  autoExtract: boolean;
  onToggleAuto: (on: boolean) => void;
  autoCrop: boolean;
  onToggleCrop: (on: boolean) => void;
  onExtract: (targets: ReceiptWithImage[]) => Promise<void>;
  onOpen: (id: string) => void;
};

export function PhotosTab({ store, issues, autoExtract, onToggleAuto, autoCrop, onToggleCrop, onExtract, onOpen }: Props) {
  const { receipts, remove } = store;
  const pending = receipts.filter((r) => r.status === "new" || r.status === "error");

  const shareAll = () => void shareFiles(receipts.map(photoFile), `영수증 사진 ${receipts.length}장`);

  const clearAll = () => {
    if (confirm(`영수증 ${receipts.length}장을 모두 지울까요? 되돌릴 수 없습니다.`)) void remove(receipts.map((r) => r.id));
  };

  if (receipts.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-illust" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <h2>영수증을 찍어보세요</h2>
        <p>
          찍은 영수증은 자동으로 날짜·가맹점·금액이 정리되고,
          <br />
          여러 장을 A4 PDF 한 파일로 내려받을 수 있습니다.
        </p>
        <PrivacyNote />
      </div>
    );
  }

  return (
    <section>
      <div className="toolbar">
        <div className="toggles">
          <label className="switch">
            <input type="checkbox" checked={autoExtract} onChange={(e) => onToggleAuto(e.target.checked)} />
            <span>찍으면 바로 인식</span>
          </label>
          <label className="switch">
            <input type="checkbox" checked={autoCrop} onChange={(e) => onToggleCrop(e.target.checked)} />
            <span>영수증만 자동 자르기</span>
          </label>
        </div>
        <div className="toolbar-actions">
          {pending.length > 0 && (
            <button className="btn primary" onClick={() => void onExtract(pending)}>
              {pending.length}장 인식
            </button>
          )}
          {canShareFile("receipt.jpg", "image/jpeg") && (
            <button className="btn" onClick={shareAll}>
              <ShareIcon /> 사진 공유
            </button>
          )}
          <button className="btn ghost danger" onClick={clearAll}>
            전체 삭제
          </button>
        </div>
      </div>

      <ul className="grid">
        {receipts.map((r) => (
          <li key={r.id} className="card">
            <button className="card-thumb" onClick={() => onOpen(r.id)} aria-label={`#${r.seq} 자세히 보기`}>
              <img src={r.url} alt="" loading="lazy" />
              <span className="seq">#{r.seq}</span>
              {issues.has(r.id) && (
                <span className="warn-dot" title={issues.get(r.id)!.join(", ")}>
                  !
                </span>
              )}
            </button>
            <div className="card-body">
              <StatusBadge receipt={r} />
              <div className="card-title">{r.data?.merchant ?? (r.status === "done" ? "가맹점 미확인" : "")}</div>
              <div className="card-meta">
                <span>{r.data?.date ?? ""}</span>
                <strong>{r.data?.total != null ? `${won(r.data.total)}원` : ""}</strong>
              </div>
              {r.status === "error" && <div className="card-error">{r.error}</div>}
            </div>
            <div className="card-actions">
              <button
                className="icon-btn"
                title="90° 회전"
                aria-label="90도 회전"
                onClick={() => void rotateQuarter(store, r)}
              >
                ⟳
              </button>
              <button
                className="icon-btn"
                title="다시 인식"
                aria-label="다시 인식"
                disabled={r.status === "extracting"}
                onClick={() => confirmReextract(r) && void onExtract([r])}
              >
                ↻
              </button>
              <button
                className="icon-btn danger"
                title="삭제"
                aria-label="삭제"
                onClick={() => confirm(`#${r.seq} 영수증을 지울까요?`) && void remove([r.id])}
              >
                ✕
              </button>
            </div>
          </li>
        ))}
      </ul>
      <PrivacyNote />
    </section>
  );
}

export function confirmReextract(r: ReceiptWithImage): boolean {
  return r.status !== "done" || confirm(`#${r.seq}을 다시 인식하면 직접 고친 내용이 덮어써집니다. 계속할까요?`);
}

export function photoFile(r: ReceiptWithImage): File {
  const date = r.data?.date ? `-${r.data.date}` : "";
  return new File([r.blob], `receipt-${r.seq}${date}.jpg`, { type: "image/jpeg" });
}

/** Turns the photo 90° clockwise and remembers it, so a later re-crop keeps the orientation. */
export async function rotateQuarter(store: ReceiptStore, r: ReceiptWithImage): Promise<void> {
  await store.replaceImage(r.id, await rotateImage(r.blob, 90), { rotation: ((r.rotation ?? 0) + 90) % 360 });
}
