import { useEffect, useMemo, useState } from "react";
import { useBackClose } from "../lib/backStack";
import { won } from "../lib/format";
import { folderBalance, type Folder, type ReceiptStore } from "../lib/store";
import { WonInput } from "./WonInput";
import { newOwnerKey, publishFolder, sharedContent, shareUrl, unpublishFolder } from "../lib/folderShare";
import { shareLink } from "../lib/share";

type Props = {
  store: ReceiptStore;
  onClose: () => void;
  /** Opened from "새 폴더": put the cursor in the name field. */
  startNew?: boolean;
  /** Opened from the 잔고 on the main screen: show this folder's settings right away. */
  editId?: string;
};

/** Folder picker: switch, create (e.g. "2026년 11월분"), set name and 잔고, delete folders. */
export function FolderSheet({ store, onClose, startNew, editId }: Props) {
  const { folders, receipts, activeFolderId } = store;
  const [name, setName] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  // Folder whose options (이름 · 잔고) are open.
  const [editing, setEditing] = useState<string | null>(editId ?? null);
  useBackClose(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const stats = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const r of receipts) {
      const s = map.get(r.folderId) ?? { count: 0, total: 0 };
      s.count++;
      s.total += r.data?.total ?? 0;
      map.set(r.folderId, s);
    }
    return map;
  }, [receipts]);

  // Newest folder first.
  const ordered = [...folders].sort((a, b) => b.createdAt - a.createdAt);
  const duplicate = folders.some((f) => f.name === name.trim());

  const create = () => {
    if (!name.trim() || duplicate) return;
    store.createFolder(name, { balance: balance ?? undefined });
    onClose();
  };

  const remove = (id: string, label: string) => {
    const count = stats.get(id)?.count ?? 0;
    const msg = count
      ? `"${label}" 폴더와 영수증 ${count}장을 이 기기에서 지울까요? 되돌릴 수 없습니다.`
      : `"${label}" 폴더를 지울까요?`;
    if (confirm(msg)) void store.removeFolder(id);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal folder-sheet" role="dialog" aria-modal aria-label="폴더" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>폴더</h2>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>

        <ul className="folder-list">
          {ordered.map((f) => {
            const s = stats.get(f.id);
            const active = f.id === activeFolderId;
            return (
              <li key={f.id} className={active ? "folder-row active" : "folder-row"}>
                <button
                  className="folder-pick"
                  onClick={() => {
                    store.setActiveFolder(f.id);
                    onClose();
                  }}
                >
                  <span className="folder-name">
                    {active && <span className="check">✓</span>}
                    {f.name}
                  </span>
                  <span className="folder-stats">
                    {s?.count ?? 0}장 · {won(s?.total ?? 0)}원
                    {folderBalance(f) != null && <BalanceLeft balance={folderBalance(f)!} spent={s?.total ?? 0} />}
                  </span>
                </button>
                <button
                  className={editing === f.id ? "icon-btn on" : "icon-btn"}
                  aria-label={`${f.name} 폴더 설정`}
                  aria-expanded={editing === f.id}
                  onClick={() => setEditing(editing === f.id ? null : f.id)}
                >
                  ⚙
                </button>
                <button className="icon-btn danger" aria-label={`${f.name} 삭제`} onClick={() => remove(f.id, f.name)}>
                  ✕
                </button>
                {editing === f.id && (
                  <FolderOptions
                    folder={f}
                    onRename={(next) => store.renameFolder(f.id, next)}
                    onBalance={(v) => store.setFolderBalance(f.id, v)}
                    store={store}
                    onDone={() => setEditing(null)}
                  />
                )}
              </li>
            );
          })}
        </ul>

        <form
          className="folder-new"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <label htmlFor="new-folder">새 폴더</label>
          <div className="folder-new-row">
            <input id="new-folder" autoFocus={startNew} value={name} onChange={(e) => setName(e.target.value)} placeholder="폴더명 입력" />
            <button className="btn primary" type="submit" disabled={!name.trim() || duplicate}>
              만들기
            </button>
          </div>
          <label className="folder-balance-field">
            <span>잔고 (선택)</span>
            <WonInput value={balance} onChange={setBalance} />
          </label>
          {duplicate && <p className="export-msg">같은 이름의 폴더가 있습니다.</p>}
        </form>
      </div>
    </div>
  );
}

function BalanceLeft({ balance, spent }: { balance: number; spent: number }) {
  const left = balance - spent;
  return left < 0 ? (
    <span className="folder-left over"> · {won(-left)}원 초과</span>
  ) : (
    <span className="folder-left"> · 남은 {won(left)}원</span>
  );
}

type OptionsProps = {
  folder: Folder;
  onRename: (name: string) => void;
  onBalance: (balance: number | null) => void;
  store: ReceiptStore;
  onDone: () => void;
};

/** 폴더 설정: name and 잔고, saved as they're edited. */
function FolderOptions({ folder, onRename, onBalance, store, onDone }: OptionsProps) {
  const [name, setName] = useState(folder.name);
  const commitName = () => {
    const next = name.trim();
    if (next && next !== folder.name) onRename(next);
    else setName(folder.name);
  };
  return (
    <div className="folder-options">
      <label className="field">
        <span>폴더 이름</span>
        <input value={name} onChange={(e) => setName(e.target.value)} onBlur={commitName} />
      </label>
      <label className="field">
        <span>처음 잔고</span>
        <WonInput value={folder.balance ?? null} onChange={onBalance} />
      </label>
      <Deposits folder={folder} store={store} />
      <p className="hint">잔고(처음 잔고 + 추가한 금액)에서 이 폴더 영수증 합계를 뺀 남은 금액을 보여 줍니다. 모두 비우면 표시하지 않습니다.</p>
      <FolderShare folder={folder} store={store} />
      <button
        className="btn small"
        onClick={() => {
          commitName();
          onDone();
        }}
      >
        완료
      </button>
    </div>
  );
}

/** 공유 (보기 전용): a link others open to see this folder's list, without photos. */
function FolderShare({ folder, store }: { folder: Folder; store: ReceiptStore }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const share = folder.share;

  const start = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const ownerKey = newOwnerKey();
      const id = await publishFolder(sharedContent(folder, store.receipts), { ownerKey });
      store.setFolderShare(folder.id, { id, ownerKey });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (!share || !confirm(`"${folder.name}" 공유를 끌까요? 링크로 더 이상 볼 수 없게 됩니다.`)) return;
    setBusy(true);
    setMessage(null);
    // Stop automatic updates first, so none can land after the delete.
    store.setFolderShare(folder.id, null);
    try {
      await unpublishFolder(share);
    } catch (e) {
      store.setFolderShare(folder.id, share);
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!share) return;
    const result = await shareLink({ title: folder.name, text: `${folder.name} 영수증 정리 (보기 전용)`, url: shareUrl(share.id) });
    if (result === "copied") setMessage("링크를 복사했습니다.");
    else if (result === "failed") setMessage("링크를 직접 복사해 주세요.");
  };

  return (
    <div className="folder-share">
      <span className="folder-share-title">공유 (보기 전용)</span>
      {share ? (
        <>
          <input className="share-link" readOnly value={shareUrl(share.id)} onFocus={(e) => e.target.select()} />
          <div className="folder-share-actions">
            <button className="btn small primary" onClick={() => void send()}>
              링크 보내기
            </button>
            <button className="btn small ghost danger" disabled={busy} onClick={() => void stop()}>
              공유 끄기
            </button>
          </div>
          <p className="hint">링크를 받은 사람은 이 폴더의 날짜·가맹점·금액·계정과목·내역과 잔고를 볼 수만 있습니다. 바꾸면 자동으로 반영됩니다.</p>
        </>
      ) : (
        <>
          <button className="btn small" disabled={busy} onClick={() => void start()}>
            {busy ? "공유 준비 중…" : "공유 켜기"}
          </button>
          <p className="hint">공유하면 이 폴더의 정리 내용(사진 제외)이 서버에 올라가고, 링크를 받은 사람이 볼 수 있습니다.</p>
        </>
      )}
      {message && <p className="export-msg">{message}</p>}
    </div>
  );
}

/** 금액 추가: money added to the 잔고 later, each line with a date, the amount and what it was for. */
function Deposits({ folder, store }: { folder: Folder; store: ReceiptStore }) {
  const [amount, setAmount] = useState<number | null>(null);
  const [memo, setMemo] = useState("");
  const [date, setDate] = useState(today);
  const deposits = [...(folder.deposits ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const total = folderBalance(folder);

  const add = () => {
    if (!amount) return;
    store.addDeposit(folder.id, { date: date || today(), amount, memo: memo.trim() });
    setAmount(null);
    setMemo("");
    setDate(today());
  };

  return (
    <div className="deposits">
      <span className="folder-share-title">금액 추가 내역</span>
      {deposits.length > 0 && (
        <ul className="deposit-list">
          {deposits.map((d) => (
            <li key={d.id}>
              <span className="deposit-date">{d.date.slice(5).replace("-", "/")}</span>
              <span className="deposit-memo">{d.memo || "내용 없음"}</span>
              <span className="deposit-amount">+{won(d.amount)}</span>
              <button
                className="icon-btn small danger"
                aria-label={`${d.memo || d.date} 추가 금액 삭제`}
                onClick={() => confirm(`+${won(d.amount)}원 (${d.memo || d.date}) 을 지울까요?`) && store.removeDeposit(folder.id, d.id)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="deposit-form">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="추가한 날짜" />
        <WonInput value={amount} onChange={setAmount} />
      </div>
      <div className="deposit-form">
        <input value={memo} placeholder="내용 (예: 11월 지원금)" onChange={(e) => setMemo(e.target.value)} aria-label="추가 내용" />
        <button className="btn small" onClick={add}>
          ＋ 금액 추가
        </button>
      </div>
      {total != null && <p className="deposit-total">잔고 합계 {won(total)}원</p>}
    </div>
  );
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
