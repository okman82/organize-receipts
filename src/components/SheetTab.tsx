import { useCallback, useState } from "react";
import type { ReceiptData } from "../../shared/receipt";
import { CATEGORIES, PAYMENTS } from "../../shared/constants";
import { buildExcel, XLSX_MIME } from "../lib/excel";
import { emptyData, parseWon, won } from "../lib/format";
import type { ReceiptStore, ReceiptWithImage } from "../lib/store";
import { ExportButtons } from "./ExportButtons";
import { StatusBadge } from "./StatusBadge";

type Props = { store: ReceiptStore; issues: Map<string, string[]>; folderName: string; onOpen: (id: string) => void };

export function SheetTab({ store, issues, folderName, onOpen }: Props) {
  const { receipts, update } = store;
  const withData = receipts.filter((r) => r.data);
  const total = withData.reduce((s, r) => s + (r.data!.total ?? 0), 0);

  const setField = <K extends keyof ReceiptData>(r: ReceiptWithImage, key: K, value: ReceiptData[K]) =>
    update(r.id, { data: { ...(r.data ?? emptyData()), [key]: value }, status: "done", error: undefined });

  const build = useCallback(() => buildExcel(receipts, folderName), [receipts, folderName]);

  if (receipts.length === 0) return <p className="empty">아직 영수증이 없습니다. 아래 버튼으로 촬영하세요.</p>;

  return (
    <section>
      <div className="toolbar">
        <div className="summary">
          <span>
            정리 {withData.length}/{receipts.length}건
          </span>
          <strong>{won(total)}원</strong>
        </div>
        <ExportButtons
          label="엑셀"
          fileName="receipts.xlsx"
          mimeType={XLSX_MIME}
          disabled={withData.length === 0}
          build={build}
        />
      </div>

      <div className="table-wrap">
        <table className="sheet">
          <thead>
            <tr>
              <th>#</th>
              <th>날짜</th>
              <th>가맹점</th>
              <th>분류</th>
              <th>결제</th>
              <th className="num">합계(원)</th>
              <th>메모</th>
              <th>확인</th>
            </tr>
          </thead>
          <tbody>
            {receipts.map((r) => {
              const d = r.data;
              const rowIssues = issues.get(r.id);
              return (
                <tr key={r.id} className={rowIssues ? "has-issue" : undefined}>
                  <td>
                    <button className="row-thumb" onClick={() => onOpen(r.id)} aria-label={`#${r.seq} 자세히`}>
                      <img src={r.url} alt="" />
                      <span>{r.seq}</span>
                    </button>
                  </td>
                  {d ? (
                    <>
                      <td>
                        <input
                          type="date"
                          value={d.date ?? ""}
                          onChange={(e) => setField(r, "date", e.target.value || null)}
                        />
                      </td>
                      <td>
                        <input
                          value={d.merchant ?? ""}
                          placeholder="가맹점"
                          onChange={(e) => setField(r, "merchant", e.target.value || null)}
                        />
                      </td>
                      <td>
                        <select value={d.category} onChange={(e) => setField(r, "category", e.target.value as ReceiptData["category"])}>
                          {CATEGORIES.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select value={d.payment} onChange={(e) => setField(r, "payment", e.target.value as ReceiptData["payment"])}>
                          {PAYMENTS.map((p) => (
                            <option key={p}>{p}</option>
                          ))}
                        </select>
                      </td>
                      <td className="num">
                        <WonInput value={d.total} onChange={(v) => setField(r, "total", v)} />
                      </td>
                      <td>
                        <input value={r.memo ?? ""} placeholder="메모" onChange={(e) => update(r.id, { memo: e.target.value })} />
                      </td>
                      <td className="issues">{rowIssues?.join(", ")}</td>
                    </>
                  ) : (
                    <td colSpan={7}>
                      <div className="pending-row">
                        <StatusBadge receipt={r} />
                        {r.status === "error" && <span className="card-error">{r.error}</span>}
                        {r.status !== "extracting" && (
                          <button className="btn small ghost" onClick={() => update(r.id, { data: emptyData(), status: "done", error: undefined })}>
                            직접 입력
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="hint">엑셀에는 영수증·품목·분류별 요약 시트가 함께 들어갑니다. 파일은 이 기기에서 만들어집니다.</p>
    </section>
  );
}

/** Amount field that shows thousands separators but edits as plain digits. */
export function WonInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="num"
      inputMode="numeric"
      value={draft ?? won(value)}
      placeholder="0"
      onFocus={() => setDraft(value == null ? "" : String(value))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) onChange(parseWon(draft));
        setDraft(null);
      }}
    />
  );
}
