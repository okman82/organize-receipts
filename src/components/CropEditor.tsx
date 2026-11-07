import { useEffect, useRef, useState } from "react";
import { useBackClose } from "../lib/backStack";
import { FULL_QUAD, type Point, type Quad } from "../lib/crop";
import { detectInBlob, renderCrop } from "../lib/image";
import type { ReceiptStore, ReceiptWithImage } from "../lib/store";

type Props = { receipt: ReceiptWithImage; store: ReceiptStore; onClose: () => void };

const CORNER_LABELS = ["왼쪽 위", "오른쪽 위", "오른쪽 아래", "왼쪽 아래"];

/** Drag the four receipt corners on the uncropped photo; applying flattens that region. */
export function CropEditor({ receipt: r, store, onClose }: Props) {
  const [original, setOriginal] = useState<{ blob: Blob; url: string; stored: boolean } | null>(null);
  const [quad, setQuad] = useState<Quad>(r.crop ?? FULL_QUAD);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  useBackClose(true, onClose);

  useEffect(() => {
    let url = "";
    let cancelled = false;
    void store.getOriginal(r.id).then((stored) => {
      if (cancelled) return;
      // Photos that were never cropped have no separate original: the current image is the original.
      const blob = stored ?? r.blob;
      url = URL.createObjectURL(blob);
      setOriginal({ blob, url, stored: Boolean(stored) });
      if (!stored) setQuad(FULL_QUAD);
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [r.id, r.blob, store]);

  const move = (e: React.PointerEvent) => {
    const i = dragging.current;
    const box = frame.current?.getBoundingClientRect();
    if (i === null || !box) return;
    const p: Point = {
      x: Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)),
      y: Math.max(0, Math.min(1, (e.clientY - box.top) / box.height)),
    };
    setQuad((q) => q.map((c, j) => (j === i ? p : c)) as Quad);
  };

  const autoDetect = async () => {
    if (!original) return;
    setMessage(null);
    setBusy("찾는 중…");
    try {
      const found = await detectInBlob(original.blob);
      if (found) setQuad(found);
      else setMessage("영수증 테두리를 찾지 못했습니다. 모서리를 직접 맞춰 주세요.");
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!original) return;
    setBusy("적용 중…");
    try {
      // A first-time original already has any earlier rotation baked in, so start that count over.
      const rotation = original.stored ? (r.rotation ?? 0) : 0;
      const img = await renderCrop(original.blob, quad, rotation);
      await store.replaceImage(r.id, img, { crop: quad, rotation }, original.stored ? undefined : original.blob);
      onClose();
    } catch (e) {
      setMessage(`자르지 못했습니다: ${e instanceof Error ? e.message : e}`);
      setBusy(null);
    }
  };

  const outline = quad.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    // Rendered inside the detail modal's backdrop; keep clicks from reaching its close handler.
    <div className="modal-backdrop crop-backdrop" onClick={(e) => e.stopPropagation()}>
      <div className="modal crop-modal" role="dialog" aria-modal aria-label="영수증 자르기">
        <header className="modal-head">
          <h2>자르기 · #{r.seq}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>
        <p className="crop-hint">네 모서리를 영수증 꼭짓점에 맞추세요. 기울어진 영수증도 반듯하게 펴집니다.</p>

        <div className="crop-stage">
          {original ? (
            <div
              className="crop-frame"
              ref={frame}
              onPointerMove={move}
              onPointerUp={() => (dragging.current = null)}
              onPointerCancel={() => (dragging.current = null)}
            >
              <img src={original.url} alt="" draggable={false} />
              <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
                <path className="crop-shade" d={`M0,0H1V1H0Z M${outline.replace(/ /g, " L")}Z`} fillRule="evenodd" />
                <polygon className="crop-line" points={outline} vectorEffect="non-scaling-stroke" />
              </svg>
              {quad.map((p, i) => (
                <button
                  key={i}
                  className="crop-handle"
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                  aria-label={`${CORNER_LABELS[i]} 모서리`}
                  onPointerDown={(e) => {
                    dragging.current = i;
                    frame.current?.setPointerCapture(e.pointerId);
                  }}
                />
              ))}
            </div>
          ) : (
            <p className="empty">불러오는 중…</p>
          )}
        </div>

        {message && <p className="export-msg crop-msg">{message}</p>}

        <footer className="modal-foot">
          <button className="btn ghost" onClick={() => setQuad(FULL_QUAD)} disabled={busy !== null}>
            전체
          </button>
          <button className="btn" onClick={() => void autoDetect()} disabled={!original || busy !== null}>
            자동 찾기
          </button>
          <div className="spacer" />
          <button className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn primary" onClick={() => void apply()} disabled={!original || busy !== null}>
            {busy ?? "적용"}
          </button>
        </footer>
      </div>
    </div>
  );
}
