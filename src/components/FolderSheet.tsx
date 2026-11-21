import { useEffect, useMemo, useState } from "react";
import { useBackClose } from "../lib/backStack";
import { won } from "../lib/format";
import type { Folder, ReceiptStore } from "../lib/store";
import { WonInput } from "./WonInput";

type Props = { store: ReceiptStore; onClose: () => void; /** Opened from "새 폴더": put the cursor in the name field. */ startNew?: boolean };

/** Folder picker: switch, create (e.g. "2026년 11월분"), set name and 잔고, delete folders. */
export function FolderSheet({ store, onClose, startNew }: Props) {
  const { folders, receipts, activeFolderId } = store;
  const [name, setName] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  // Folder whose options (이름 · 잔고) are open.
  const [editing, setEditing] = useState<string | null>(null);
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
                    {f.balance != null && <BalanceLeft balance={f.balance} spent={s?.total ?? 0} />}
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
  onDone: () => void;
};

/** 폴더 설정: name and 잔고, saved as they're edited. */
function FolderOptions({ folder, onRename, onBalance, onDone }: OptionsProps) {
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
        <span>잔고</span>
        <WonInput value={folder.balance ?? null} onChange={onBalance} />
      </label>
      <p className="hint">잔고를 넣으면 이 폴더 영수증 합계를 뺀 남은 금액을 보여 줍니다. 비우면 표시하지 않습니다.</p>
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
