import { useCallback, useEffect, useMemo, useState } from "react";
import type { SharedFolder } from "../../shared/receipt";
import { loadShared } from "../lib/folderShare";
import { won } from "../lib/format";

const WEEKDAYS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

/** /s/<id>: a shared folder, read-only — total, 잔고, and the receipt list by day. No photos. */
export function SharedView({ id }: { id: string }) {
  const [folder, setFolder] = useState<SharedFolder | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    loadShared(id)
      .then((f) => {
        setFolder(f);
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [id]);

  // Pick up the owner's changes when the viewer comes back to the page.
  useEffect(() => {
    refresh();
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  useEffect(() => {
    if (folder) document.title = `${folder.name} · 영수증 정리`;
  }, [folder]);

  const days = useMemo(() => {
    const map = new Map<string, SharedFolder["rows"]>();
    for (const r of folder?.rows ?? []) map.set(r.date ?? "", [...(map.get(r.date ?? "") ?? []), r]);
    return [...map].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : b.localeCompare(a)));
  }, [folder]);

  const total = folder?.rows.reduce((s, r) => s + (r.total ?? 0), 0) ?? 0;

  return (
    <div className="app shared-view">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            ₩
          </span>
          <h1>영수증 정리</h1>
          <span className="shared-badge">보기 전용</span>
        </div>
      </header>

      <main className="content">
        {error && !folder ? (
          <div className="empty-state">
            <h2>공유된 폴더를 열 수 없습니다</h2>
            <p>{error}</p>
            <button className="btn" onClick={refresh}>
              다시 시도
            </button>
          </div>
        ) : !folder ? (
          <p className="empty">불러오는 중…</p>
        ) : (
          <section className="ledger">
            <div className="stub">
              <p className="stub-folder shared-folder-name">{folder.name}</p>
              <p className="stub-total" aria-label={`합계 ${won(total)}원`}>
                <span className="stub-won">₩</span>
                {won(total)}
              </p>
              {folder.balance != null && <Balance folder={folder} balance={folder.balance} spent={total} />}
              <p className="stub-meta">
                영수증 {folder.rows.length}장 · {updatedLabel(folder.updatedAt)} 기준
              </p>
            </div>

            {folder.rows.length === 0 ? (
              <p className="empty">아직 정리된 영수증이 없습니다.</p>
            ) : (
              days.map(([date, rows]) => (
                <div key={date || "none"} className="day">
                  <h3 className="day-head">
                    <span>{date ? dayLabel(date) : "날짜 없음"}</span>
                    <span className="day-sum">{won(rows.reduce((s, r) => s + (r.total ?? 0), 0))}</span>
                  </h3>
                  <ul className="rows">
                    {rows.map((r) => (
                      <li key={r.seq} className="entry shared-entry">
                        <span className="entry-main">
                          <span className="entry-title">{r.merchant ?? `영수증 #${r.seq}`}</span>
                          <span className="entry-sub">{[r.account, r.memo].filter(Boolean).join(" · ")}</span>
                        </span>
                        <span className="entry-amount">{r.total != null ? won(r.total) : ""}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
            <p className="hint shared-note">
              주인이 공유한 폴더를 보기만 할 수 있습니다. 영수증 사진은 포함되지 않습니다.{" "}
              <button className="link-btn" onClick={refresh}>
                새로고침
              </button>
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

/** 잔고 meter; tapping it opens 입금 현황 (처음 잔고 and each amount added). */
function Balance({ folder, balance, spent }: { folder: SharedFolder; balance: number; spent: number }) {
  const [open, setOpen] = useState(false);
  const left = balance - spent;
  const used = balance > 0 ? spent / balance : spent > 0 ? 1 : 0;
  const level = left < 0 ? "over" : used >= 0.8 ? "low" : "ok";
  const deposits = folder.deposits ?? [];
  return (
    <>
    <button className={`balance ${level}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`잔고 ${won(balance)}원, 눌러서 입금 현황 ${open ? "닫기" : "보기"}`}>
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
        <span>
          {Math.round(used * 100)}% 사용 {open ? "▴" : "▾"}
        </span>
      </span>
    </button>
    {open && (
      <div className="deposit-view">
        <p className="folder-share-title">입금 현황</p>
        <ul className="deposit-list">
          {folder.startBalance != null && (
            <li>
              <span className="deposit-date">처음</span>
              <span className="deposit-memo">처음 잔고</span>
              <span className="deposit-amount">{won(folder.startBalance)}</span>
            </li>
          )}
          {deposits.map((d, i) => (
            <li key={i}>
              <span className="deposit-date">{d.date ? d.date.slice(5).replace("-", "/") : "-"}</span>
              <span className="deposit-memo">{d.memo || "내용 없음"}</span>
              <span className="deposit-amount">+{won(d.amount)}</span>
            </li>
          ))}
          {folder.startBalance == null && deposits.length === 0 && (
            <li>
              <span className="deposit-memo">입금 내역이 없습니다.</span>
            </li>
          )}
        </ul>
        <p className="deposit-total">잔고 합계 {won(balance)}원</p>
      </div>
    )}
    </>
  );
}

function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(y, m - 1, d);
  return Number.isNaN(day.getTime()) ? date : `${m}월 ${d}일 ${WEEKDAYS[day.getDay()]}`;
}

function updatedLabel(at: number): string {
  const d = new Date(at);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
