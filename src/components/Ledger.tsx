import { useEffect, useMemo, useState } from "react";
import { useBackClose } from "../lib/backStack";
import { won, emptyData } from "../lib/format";
import { photoFile } from "../lib/actions";
import { canShareFile, shareFiles } from "../lib/share";
import { folderBalance, type Folder, type ReceiptStore, type ReceiptWithImage } from "../lib/store";
import { ShareIcon } from "./ExportButtons";
import { Credit } from "./Credit";
import { PrivacyNote } from "./PrivacyNote";
import { StatusBadge } from "./StatusBadge";

type Props = {
  store: ReceiptStore;
  folder: Folder;
  issues: Map<string, string[]>;
  autoExtract: boolean;
  onToggleAuto: (on: boolean) => void;
  autoCrop: boolean;
  onToggleCrop: (on: boolean) => void;
  onExtract: (targets: ReceiptWithImage[]) => Promise<void>;
  onOpen: (id: string) => void;
  onOpenFolders: () => void;
  onNewFolder: () => void;
  /** Opens this folder's settings (잔고 and 금액 추가). */
  onEditFolder: () => void;
};

const WEEKDAYS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];
const NO_DATE = "";

/** One-screen ledger: the folder's running total as a receipt stub, then every receipt by day. */
export function Ledger(props: Props) {
  const { store, folder, issues, onExtract, onOpen } = props;
  const { receipts } = store;
  const total = receipts.reduce((s, r) => s + (r.data?.total ?? 0), 0);
  const extracting = receipts.filter((r) => r.status === "extracting").length;
  const pending = receipts.filter((r) => r.status === "new" || r.status === "error");

  const categories = useMemo(() => {
    const sums = new Map<string, number>();
    for (const r of receipts) if (r.data?.total) sums.set(r.data.category, (sums.get(r.data.category) ?? 0) + r.data.total);
    const all = [...sums].sort((a, b) => b[1] - a[1]);
    const sum = all.reduce((s, [, v]) => s + v, 0);
    return all.map(([name, value]) => ({ name, value, pct: sum ? Math.round((value / sum) * 100) : 0 }));
  }, [receipts]);

  // Newest day first; receipts not yet read (no date) stay on top so they're seen.
  const days = useMemo(() => {
    const map = new Map<string, ReceiptWithImage[]>();
    for (const r of receipts) {
      const key = r.data?.date ?? NO_DATE;
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    return [...map]
      .sort(([a], [b]) => (a === NO_DATE ? -1 : b === NO_DATE ? 1 : b.localeCompare(a)))
      .map(([date, list]) => ({ date, list: list.sort((a, b) => b.seq - a.seq) }));
  }, [receipts]);

  // Selection mode: tapping rows picks them for moving to another folder or deleting together.
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const selecting = selected !== null;
  const exitSelect = () => setSelected(null);
  useBackClose(selecting, exitSelect);
  // A different folder starts fresh, without the last folder's selection or move note.
  useEffect(() => {
    setSelected(null);
    setMoved(null);
  }, [folder.id]);
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const picked = receipts.filter((r) => selected?.has(r.id));
  const otherFolders = store.folders.filter((f) => f.id !== folder.id);

  const moveSelected = (folderId: string) => {
    let target = store.folders.find((f) => f.id === folderId);
    if (folderId === "new") {
      const name = prompt("새 폴더 이름", "")?.trim();
      if (!name) return;
      target = store.createFolder(name, { stay: true });
    }
    if (!target || picked.length === 0) return;
    store.moveToFolder(picked.map((r) => r.id), target.id);
    exitSelect();
    setMoved(`${picked.length}장을 "${target.name}"(으)로 옮겼습니다.`);
  };
  const removeSelected = () => {
    if (picked.length && confirm(`선택한 영수증 ${picked.length}장을 지울까요? 되돌릴 수 없습니다.`)) {
      void store.remove(picked.map((r) => r.id));
      exitSelect();
    }
  };

  // 직접 입력: a receipt with no photo, opened straight away for typing in (today's date to start).
  const addManual = () => {
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    onOpen(store.addManual(folder.id, { ...emptyData(), date }));
  };
  const photos = receipts.filter((r) => !r.manual);

  const clearAll = () => {
    if (confirm(`"${folder.name}"의 영수증 ${receipts.length}장을 모두 지울까요? 되돌릴 수 없습니다.`))
      void store.remove(receipts.map((r) => r.id));
  };

  return (
    <section className="ledger">
      <div className="stub">
        <div className="stub-head">
          <button className="stub-folder" onClick={props.onOpenFolders} aria-label={`폴더 ${folder.name}, 다른 폴더 고르기`}>
            <FolderIcon />
            <span className="stub-folder-name">{folder.name}</span>
            <span aria-hidden>▾</span>
          </button>
          <button className="stub-new" onClick={props.onNewFolder}>
            <span aria-hidden>＋</span> 새 폴더
          </button>
        </div>
        <p className="stub-total" aria-label={`합계 ${won(total)}원`}>
          <span className="stub-won">₩</span>
          {won(total)}
        </p>
        <BalanceMeter balance={folderBalance(folder) ?? undefined} spent={total} onSet={props.onEditFolder} />
        <p className="stub-meta">
          영수증 {receipts.length}장
          {issues.size > 0 && <span className="stub-warn">확인 필요 {issues.size}장</span>}
          {extracting > 0 && <span>인식 중 {extracting}장</span>}
        </p>
        {categories.length > 0 && (
          <>
            <div className="cat-bar" role="img" aria-label={categories.map((c) => `${c.name} ${c.pct}%`).join(", ")}>
              {categories.map((c, i) => (
                <span key={c.name} style={{ flex: c.value, background: catColor(i) }} />
              ))}
            </div>
            <ul className="cat-legend">
              {categories.slice(0, 4).map((c, i) => (
                <li key={c.name}>
                  <i style={{ background: catColor(i) }} aria-hidden />
                  {c.name} {c.pct}%
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {moved && <p className="ledger-note">{moved}</p>}

      {receipts.length === 0 ? (
        <div className="ledger-empty">
          <h2>첫 영수증을 찍어 보세요</h2>
          <p>찍으면 영수증만 잘라서 날짜·가맹점·금액을 이 목록에 정리합니다.</p>
          <button className="btn" onClick={addManual}>
            ✎ 영수증 없이 직접 입력
          </button>
        </div>
      ) : (
        <>
          <div className="toolbar">
            <div className="toggles">
              <label className="switch">
                <input type="checkbox" checked={props.autoExtract} onChange={(e) => props.onToggleAuto(e.target.checked)} />
                <span>찍으면 바로 인식</span>
              </label>
              <label className="switch">
                <input type="checkbox" checked={props.autoCrop} onChange={(e) => props.onToggleCrop(e.target.checked)} />
                <span>영수증만 자동 자르기</span>
              </label>
            </div>
            <div className="toolbar-actions">
              {pending.length > 0 && (
                <button className="btn primary small" onClick={() => void onExtract(pending)}>
                  {pending.length}장 인식
                </button>
              )}
              <button className="btn small" onClick={addManual}>
                ✎ 직접 입력
              </button>
              {photos.length > 0 && canShareFile("receipt.jpg", "image/jpeg") && (
                <button className="btn small" onClick={() => void shareFiles(photos.map(photoFile))}>
                  <ShareIcon /> 사진
                </button>
              )}
              <button className="btn small" onClick={() => (setMoved(null), setSelected(new Set()))}>
                선택
              </button>
              <button className="btn ghost danger small" onClick={clearAll}>
                전체 삭제
              </button>
            </div>
          </div>

          {days.map(({ date, list }) => (
            <div key={date || "none"} className="day">
              <h3 className="day-head">
                <span>{date ? dayLabel(date) : "날짜 확인 전"}</span>
                {date && <span className="day-sum">{won(list.reduce((s, r) => s + (r.data?.total ?? 0), 0))}</span>}
              </h3>
              <ul className="rows">
                {list.map((r) => (
                  <li key={r.id}>
                    <button
                      className={["entry", issues.has(r.id) && "has-issue", selected?.has(r.id) && "picked"].filter(Boolean).join(" ")}
                      aria-pressed={selecting ? selected.has(r.id) : undefined}
                      onClick={() => (selecting ? toggle(r.id) : onOpen(r.id))}
                    >
                      {selecting && <span className="entry-check" aria-hidden>{selected.has(r.id) ? "✓" : ""}</span>}
                      {r.manual ? (
                        <span className="entry-thumb manual" aria-label="직접 입력">
                          ✎
                        </span>
                      ) : (
                        <img className="entry-thumb" src={r.url} alt="" loading="lazy" />
                      )}
                      <span className="entry-main">
                        <span className="entry-title">
                          {r.data?.merchant ?? (r.status === "done" ? "가맹점 미확인" : `영수증 #${r.seq}`)}
                        </span>
                        <span className="entry-sub">
                          {r.data ? (
                            issues.get(r.id)?.[0] ? (
                              <span className="entry-issue">{issues.get(r.id)![0]}</span>
                            ) : (
                              [r.data.category, r.data.time].filter(Boolean).join(" ")
                            )
                          ) : (
                            <>
                              <StatusBadge receipt={r} />
                              {/* the error field also carries "retrying" notes while recognition is still running */}
                              {r.error && <span className="entry-issue">{r.error}</span>}
                            </>
                          )}
                        </span>
                      </span>
                      <span className="entry-amount">{r.data?.total != null ? won(r.data.total) : ""}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
      {selecting && (
        <div className="select-bar" role="toolbar" aria-label="선택한 영수증">
          <span className="select-count">{picked.length}장 선택</span>
          <button
            className="btn small ghost"
            onClick={() => setSelected(picked.length === receipts.length ? new Set() : new Set(receipts.map((r) => r.id)))}
          >
            {picked.length === receipts.length ? "선택 해제" : "전체 선택"}
          </button>
          <div className="spacer" />
          <select
            className="select-move"
            value=""
            disabled={picked.length === 0}
            onChange={(e) => moveSelected(e.target.value)}
            aria-label="선택한 영수증을 옮길 폴더"
          >
            <option value="">폴더 이동</option>
            {otherFolders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
            <option value="new">＋ 새 폴더 만들기</option>
          </select>
          <button className="btn small ghost danger" disabled={picked.length === 0} onClick={removeSelected}>
            삭제
          </button>
          <button className="btn small" onClick={exitSelect}>
            취소
          </button>
        </div>
      )}
      <PrivacyNote />
      <Credit />
    </section>
  );
}

/** 잔고 − 영수증 합계 at a glance: what's left, and a bar of how much of the 잔고 is used. */
function BalanceMeter({ balance, spent, onSet }: { balance?: number; spent: number; onSet: () => void }) {
  if (balance == null)
    return (
      <button className="balance-add" onClick={onSet}>
        ＋ 잔고 입력하고 남은 금액 보기
      </button>
    );
  const left = balance - spent;
  const used = balance > 0 ? spent / balance : spent > 0 ? 1 : 0;
  const level = left < 0 ? "over" : used >= 0.8 ? "low" : "ok";
  return (
    <button className={`balance ${level}`} onClick={onSet} aria-label={`잔고 ${won(balance)}원, ${left < 0 ? `${won(-left)}원 초과` : `남은 금액 ${won(left)}원`}. 눌러서 잔고와 추가 내역 보기`}>
      <span className="balance-row">
        <span className="balance-label">{left < 0 ? "잔고 초과" : "남은 금액"}</span>
        <span className="balance-left">
          {left < 0 && "−"}
          {won(Math.abs(left))}
          <small>원</small>
        </span>
      </span>
      <span className="balance-bar" aria-hidden>
        <span style={{ width: `${Math.min(100, Math.round(used * 100))}%` }} />
      </span>
      <span className="balance-row balance-sub">
        <span>
          잔고 {won(balance)} − 사용 {won(spent)}
        </span>
        <span>{Math.round(used * 100)}% 사용</span>
      </span>
    </button>
  );
}

function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(y, m - 1, d);
  return Number.isNaN(day.getTime()) ? date : `${m}월 ${d}일 ${WEEKDAYS[day.getDay()]}`;
}

/** Biggest category in full accent, then progressively lighter tints of it. */
function catColor(i: number): string {
  const mix = [100, 70, 48, 30][i] ?? 16;
  return `color-mix(in srgb, var(--accent) ${mix}%, var(--surface-2))`;
}

function FolderIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" strokeLinejoin="round" />
    </svg>
  );
}
