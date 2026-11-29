import { useEffect, useMemo, useState } from "react";
import { useBackClose } from "../lib/backStack";
import { won } from "../lib/format";
import { folderBalance, monthFolderName, type Folder, type ReceiptStore } from "../lib/store";
import { WonInput } from "./WonInput";
import { newOwnerKey, publishFolder, sharedContent, shareUrl, unpublishFolder } from "../lib/folderShare";
import { shareLink } from "../lib/share";

type Props = {
  store: ReceiptStore;
  onClose: () => void;
  /** Opened from "새 폴더": go straight to the create screen. */
  startNew?: boolean;
  /** Opened from the 잔고 on the main screen: go straight to this folder's settings. */
  editId?: string;
};

type View = { kind: "list" } | { kind: "new" } | { kind: "edit"; id: string };

/**
 * 폴더: a list to switch folders, a create screen, and a settings screen per folder (이름, 잔고·금액 추가,
 * 공유, 삭제). Each screen has its own header; back returns to the list, or closes the sheet when the
 * screen was opened directly from the main screen.
 */
export function FolderSheet({ store, onClose, startNew, editId }: Props) {
  const initial: View = editId ? { kind: "edit", id: editId } : startNew ? { kind: "new" } : { kind: "list" };
  const [view, setView] = useState<View>(initial);
  const direct = initial.kind !== "list";
  const toList = () => (direct ? onClose() : setView({ kind: "list" }));
  useBackClose(true, onClose);
  // A screen opened from the list gets its own back step, so back returns to the list.
  useBackClose(view.kind !== "list" && !direct, () => setView({ kind: "list" }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const editing = view.kind === "edit" ? store.folders.find((f) => f.id === view.id) : undefined;
  const title = view.kind === "new" ? "새 폴더" : view.kind === "edit" ? "폴더 설정" : "폴더";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal folder-sheet" role="dialog" aria-modal aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          {view.kind !== "list" && (
            <button className="icon-btn" onClick={toList} aria-label={direct ? "닫기" : "폴더 목록으로"}>
              ←
            </button>
          )}
          <h2 className="sheet-title">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>

        {view.kind === "list" && (
          <FolderList store={store} onPick={onClose} onEdit={(id) => setView({ kind: "edit", id })} onNew={() => setView({ kind: "new" })} />
        )}
        {view.kind === "new" && <NewFolder store={store} onCreated={onClose} />}
        {view.kind === "edit" &&
          (editing ? (
            <FolderSettings key={editing.id} folder={editing} store={store} onDeleted={toList} onDone={toList} />
          ) : (
            <p className="empty">폴더를 찾을 수 없습니다.</p>
          ))}
      </div>
    </div>
  );
}

/** Folders newest first; tap to open one, ⚙ for its settings. */
function FolderList({
  store,
  onPick,
  onEdit,
  onNew,
}: {
  store: ReceiptStore;
  onPick: () => void;
  onEdit: (id: string) => void;
  onNew: () => void;
}) {
  const stats = useFolderStats(store);
  const ordered = [...store.folders].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <>
      <ul className="folder-list">
        {ordered.map((f) => {
          const s = stats.get(f.id);
          const active = f.id === store.activeFolderId;
          const balance = folderBalance(f);
          return (
            <li key={f.id} className={active ? "folder-row active" : "folder-row"}>
              <button
                className="folder-pick"
                onClick={() => {
                  store.setActiveFolder(f.id);
                  onPick();
                }}
              >
                <span className="folder-name">
                  {active && <span className="check">✓</span>}
                  {f.name}
                  {f.share && <span className="folder-tag">공유 중</span>}
                </span>
                <span className="folder-stats">
                  {s?.count ?? 0}장 · {won(s?.total ?? 0)}원
                  {balance != null && <BalanceLeft balance={balance} spent={s?.total ?? 0} />}
                </span>
              </button>
              <button className="icon-btn folder-gear" aria-label={`${f.name} 폴더 설정`} onClick={() => onEdit(f.id)}>
                ⚙
              </button>
            </li>
          );
        })}
      </ul>
      <div className="sheet-foot">
        <button className="btn primary big sheet-cta" onClick={onNew}>
          ＋ 새 폴더 만들기
        </button>
      </div>
    </>
  );
}

/** 새 폴더: name (this and next month suggested) and an optional 처음 잔고. */
function NewFolder({ store, onCreated }: { store: ReceiptStore; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  const duplicate = store.folders.some((f) => f.name === name.trim());
  const now = new Date();
  const suggestions = [monthFolderName(now), monthFolderName(new Date(now.getFullYear(), now.getMonth() + 1, 1))].filter(
    (n) => !store.folders.some((f) => f.name === n),
  );

  const create = () => {
    if (!name.trim() || duplicate) return;
    store.createFolder(name, { balance: balance ?? undefined });
    onCreated();
  };

  return (
    <form
      className="sheet-body"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <section className="sheet-card">
        <label className="field">
          <span>폴더 이름</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="폴더명 입력" />
        </label>
        {suggestions.length > 0 && (
          <div className="chips">
            {suggestions.map((n) => (
              <button key={n} type="button" className={name === n ? "chip on" : "chip"} onClick={() => setName(n)}>
                {n}
              </button>
            ))}
          </div>
        )}
        {duplicate && <p className="export-msg">같은 이름의 폴더가 있습니다.</p>}
      </section>
      <section className="sheet-card">
        <label className="field">
          <span>처음 잔고 (선택)</span>
          <WonInput value={balance} onChange={setBalance} />
        </label>
        <p className="hint">넣으면 영수증 합계를 뺀 남은 금액을 보여 줍니다. 나중에 폴더 설정에서 금액을 추가할 수 있습니다.</p>
      </section>
      <div className="sheet-foot">
        <button className="btn primary big sheet-cta" type="submit" disabled={!name.trim() || duplicate}>
          만들기
        </button>
      </div>
    </form>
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

/** Receipt count and total per folder. */
function useFolderStats(store: ReceiptStore) {
  return useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const r of store.receipts) {
      const s = map.get(r.folderId) ?? { count: 0, total: 0 };
      s.count++;
      s.total += r.data?.total ?? 0;
      map.set(r.folderId, s);
    }
    return map;
  }, [store.receipts]);
}

/** 폴더 설정: 기본 정보, 잔고(처음 잔고 + 금액 추가), 공유, 삭제 — each in its own card, saved as edited. */
function FolderSettings({
  folder,
  store,
  onDeleted,
  onDone,
}: {
  folder: Folder;
  store: ReceiptStore;
  onDeleted: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(folder.name);
  const stats = useFolderStats(store).get(folder.id);
  const balance = folderBalance(folder);
  const commitName = () => {
    const next = name.trim();
    if (next && next !== folder.name) store.renameFolder(folder.id, next);
    else setName(folder.name);
  };
  const remove = () => {
    const count = stats?.count ?? 0;
    const msg = count
      ? `"${folder.name}" 폴더와 영수증 ${count}장을 이 기기에서 지울까요? 되돌릴 수 없습니다.`
      : `"${folder.name}" 폴더를 지울까요?`;
    if (!confirm(msg)) return;
    onDeleted();
    void store.removeFolder(folder.id);
  };

  return (
    <div className="sheet-body">
      <section className="sheet-card">
        <h3 className="sheet-card-title">기본 정보</h3>
        <label className="field">
          <span>폴더 이름</span>
          <input value={name} onChange={(e) => setName(e.target.value)} onBlur={commitName} />
        </label>
        <p className="hint">
          영수증 {stats?.count ?? 0}장 · 합계 {won(stats?.total ?? 0)}원
          {balance != null && <BalanceLeft balance={balance} spent={stats?.total ?? 0} />}
        </p>
      </section>

      <section className="sheet-card">
        <h3 className="sheet-card-title">잔고</h3>
        <label className="field">
          <span>처음 잔고</span>
          <WonInput value={folder.balance ?? null} onChange={(v) => store.setFolderBalance(folder.id, v)} />
        </label>
        <Deposits folder={folder} store={store} />
        <p className="hint">잔고(처음 잔고 + 추가한 금액)에서 영수증 합계를 뺀 남은 금액을 메인 화면에 보여 줍니다.</p>
      </section>

      <section className="sheet-card">
        <FolderShare folder={folder} store={store} />
      </section>

      <section className="sheet-card danger-zone">
        <button className="btn ghost danger" onClick={remove}>
          이 폴더 삭제
        </button>
      </section>

      <div className="sheet-foot">
        <button
          className="btn primary big sheet-cta"
          onClick={() => {
            commitName();
            onDone();
          }}
        >
          완료
        </button>
      </div>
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
