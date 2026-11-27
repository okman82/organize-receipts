import { useEffect, useState } from "react";
import { CATEGORIES, PAYMENTS } from "../../shared/constants";
import type { ReceiptData, ReceiptItem } from "../../shared/receipt";
import { useBackClose } from "../lib/backStack";
import { emptyData } from "../lib/format";
import { canShareFile, saveFile, shareFiles } from "../lib/share";
import type { ReceiptStore, ReceiptWithImage } from "../lib/store";
import { CropEditor } from "./CropEditor";
import { ShareIcon } from "./ExportButtons";
import { confirmReextract, photoFile, rotateQuarter } from "../lib/actions";
import { WonInput } from "./WonInput";
import { StatusBadge } from "./StatusBadge";
import { ExpenseFields } from "./ExpenseFields";

type Props = {
  receipt: ReceiptWithImage;
  issues: string[];
  store: ReceiptStore;
  onExtract: () => void;
  onClose: () => void;
};

export function ReceiptDetail({ receipt: r, issues, store, onExtract, onClose: close }: Props) {
  const d = r.data;
  const [cropping, setCropping] = useState(false);
  // A hand-typed receipt closed before anything was entered isn't kept as an empty row.
  const onClose = () => {
    if (r.manual && !d?.merchant && d?.total == null && !d?.items.length) void store.remove([r.id]);
    close();
  };
  useBackClose(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !cropping && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Typing data in by hand counts as done, so a failed receipt stops showing its error.
  const set = (patch: Partial<ReceiptData>) =>
    store.update(r.id, { data: { ...(d ?? emptyData()), ...patch }, status: "done", error: undefined });
  const setItem = (i: number, patch: Partial<ReceiptItem>) =>
    set({ items: d!.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal aria-label={`영수증 #${r.seq}`} onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>
            #{r.seq} <StatusBadge receipt={r} />
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>

        <div className="modal-body">
          {r.manual ? (
            <div className="detail-image manual">
              <p>✎ 영수증 사진 없이 직접 입력한 항목입니다.</p>
            </div>
          ) : (
            <div className="detail-image">
              <img src={r.url} alt={`영수증 #${r.seq}`} />
            </div>
          )}

          <div className="detail-form">
            {issues.length > 0 && (
              <ul className="issue-list">
                {issues.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
            {r.status === "error" && <p className="card-error">{r.error}</p>}

            {!d ? (
              <div className="detail-empty">
                <p>아직 인식되지 않았습니다.</p>
                <button className="btn primary" onClick={onExtract} disabled={r.status === "extracting"}>
                  인식하기
                </button>
                <button className="btn ghost" onClick={() => set({})}>
                  직접 입력
                </button>
              </div>
            ) : (
              <>
                {d.note && <p className="note">AI 메모: {d.note}</p>}
                <div className="fields">
                  <Field label="날짜">
                    <input type="date" value={d.date ?? ""} onChange={(e) => set({ date: e.target.value || null })} />
                  </Field>
                  <Field label="시각">
                    <input type="time" value={d.time ?? ""} onChange={(e) => set({ time: e.target.value || null })} />
                  </Field>
                  <Field label="가맹점" wide>
                    <input value={d.merchant ?? ""} onChange={(e) => set({ merchant: e.target.value || null })} />
                  </Field>
                  <Field label="사업자번호">
                    <input value={d.bizNo ?? ""} onChange={(e) => set({ bizNo: e.target.value || null })} />
                  </Field>
                  <Field label="분류">
                    <select value={d.category} onChange={(e) => set({ category: e.target.value as ReceiptData["category"] })}>
                      {CATEGORIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="결제수단">
                    <select value={d.payment} onChange={(e) => set({ payment: e.target.value as ReceiptData["payment"] })}>
                      {PAYMENTS.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="카드사">
                    <input value={d.cardIssuer ?? ""} onChange={(e) => set({ cardIssuer: e.target.value || null })} />
                  </Field>
                  <Field label="공급가액">
                    <WonInput value={d.supply} onChange={(v) => set({ supply: v })} />
                  </Field>
                  <Field label="부가세">
                    <WonInput value={d.vat} onChange={(v) => set({ vat: v })} />
                  </Field>
                  <Field label="합계" wide>
                    <WonInput value={d.total} onChange={(v) => set({ total: v })} />
                  </Field>
                  <Field label="폴더" wide>
                    <select value={r.folderId} onChange={(e) => store.moveToFolder(r.id, e.target.value)}>
                      {store.folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="메모" wide>
                    <input value={r.memo ?? ""} onChange={(e) => store.update(r.id, { memo: e.target.value })} />
                  </Field>
                </div>

                <ExpenseFields receipt={r} store={store} />

                <h3 className="items-title">품목 {d.items.length}개</h3>
                {d.items.length > 0 && (
                <table className="items">
                  <thead>
                    <tr>
                      <th>품목</th>
                      <th className="num">수량</th>
                      <th className="num">금액</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.map((it, i) => (
                      <tr key={i}>
                        <td>
                          <input value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                        </td>
                        <td className="num qty">
                          <WonInput value={it.qty} onChange={(v) => setItem(i, { qty: v })} />
                        </td>
                        <td className="num">
                          <WonInput value={it.amount} onChange={(v) => setItem(i, { amount: v })} />
                        </td>
                        <td>
                          <button
                            className="icon-btn small"
                            aria-label="품목 삭제"
                            onClick={() => set({ items: d.items.filter((_, j) => j !== i) })}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                )}
                <button
                  className="btn small ghost"
                  onClick={() => set({ items: [...d.items, { name: "", qty: 1, unitPrice: null, amount: null }] })}
                >
                  + 품목 추가
                </button>
              </>
            )}
          </div>
        </div>

        <footer className="modal-foot">
          <button className="btn ghost danger" onClick={() => confirm(`#${r.seq} 영수증을 지울까요?`) && (onClose(), void store.remove([r.id]))}>
            삭제
          </button>
          <div className="spacer" />
          {r.manual ? null : canShareFile("receipt.jpg", "image/jpeg") ? (
            <button className="btn" onClick={() => void shareFiles([photoFile(r)])}>
              <ShareIcon /> 공유
            </button>
          ) : (
            <button className="btn" onClick={() => void saveFile(photoFile(r))}>
              사진 저장
            </button>
          )}
          {!r.manual && (
            <>
              <button className="btn" onClick={() => setCropping(true)}>
                ✂ 자르기
              </button>
              <button className="btn" onClick={() => void rotateQuarter(store, r)}>
                ⟳ 회전
              </button>
              <button className="btn" disabled={r.status === "extracting"} onClick={() => confirmReextract(r) && onExtract()}>
                ↻ 다시 인식
              </button>
            </>
          )}
          <button className="btn primary" onClick={onClose}>
            완료
          </button>
        </footer>
      </div>
      {cropping && <CropEditor receipt={r} store={store} onClose={() => setCropping(false)} />}
    </div>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={wide ? "field wide" : "field"}>
      <span>{label}</span>
      {children}
    </label>
  );
}
