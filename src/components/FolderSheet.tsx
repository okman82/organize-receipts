import { useEffect, useMemo, useState } from "react";
import { useBackClose } from "../lib/backStack";
import { won } from "../lib/format";
import type { ReceiptStore } from "../lib/store";

type Props = { store: ReceiptStore; onClose: () => void; /** Opened from "새 폴더": put the cursor in the name field. */ startNew?: boolean };

/** Folder picker: switch, create (e.g. "2026년 11월분"), rename and delete folders. */
export function FolderSheet({ store, onClose, startNew }: Props) {
  const { folders, receipts, activeFolderId } = store;
  const [name, setName] = useState("");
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
    store.createFolder(name);
    onClose();
  };

  const rename = (id: string, current: string) => {
    const next = prompt("폴더 이름", current)?.trim();
    if (next && next !== current) store.renameFolder(id, next);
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
                  </span>
                </button>
                <button className="icon-btn" aria-label={`${f.name} 이름 변경`} onClick={() => rename(f.id, f.name)}>
                  ✎
                </button>
                <button className="icon-btn danger" aria-label={`${f.name} 삭제`} onClick={() => remove(f.id, f.name)}>
                  ✕
                </button>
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
          {duplicate && <p className="export-msg">같은 이름의 폴더가 있습니다.</p>}
        </form>
      </div>
    </div>
  );
}
