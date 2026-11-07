import { useEffect, useRef, useState } from "react";
import { useBackClose } from "../lib/backStack";

const DURATION_MS = 5000;
const REDUCED_DURATION_MS = 1600;
/** The total ticks up while the 합계 line is being printed. */
const COUNT_FROM_MS = 2500;
const COUNT_TO_MS = 3300;
const TOTAL = 1_284_500;

const ROWS: [string, string][] = [
  ["찍기", "한 장씩"],
  ["정리", "자동으로"],
  ["PDF / 엑셀", "한 번에"],
];

/**
 * Opening sequence: a thermal printer feeds out a receipt whose line items are what the app does,
 * ending on a running total; the receipt is then torn off upward to reveal the app.
 */
export function Intro({ onDone }: { onDone: () => void }) {
  const [total, setTotal] = useState(0);
  const done = useRef(false);
  const reduced = prefersReducedMotion();

  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };
  // Back during the intro skips it rather than leaving the app.
  useBackClose(true, finish);

  useEffect(() => {
    const timer = setTimeout(finish, reduced ? REDUCED_DURATION_MS : DURATION_MS);
    if (reduced) {
      setTotal(TOTAL);
      return () => clearTimeout(timer);
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, Math.max(0, (now - start - COUNT_FROM_MS) / (COUNT_TO_MS - COUNT_FROM_MS)));
      setTotal(Math.round(TOTAL * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
    // Runs once: finish only reads a ref and the stable onDone.
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => (e.key === "Escape" || e.key === "Enter" || e.key === " ") && finish();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={reduced ? "intro reduced" : "intro"} onClick={finish} role="presentation">
      <div className="intro-printer" aria-hidden />
      <div className="intro-feed">
        <div className="intro-receipt" aria-label="영수증 정리: 찍기, 정리, PDF와 엑셀 내보내기">
          <p className="intro-brand">영수증 정리</p>
          <p className="intro-rule" aria-hidden />
          {ROWS.map(([item, qty]) => (
            <p key={item} className="intro-row">
              <span className="intro-item">{item}</span>
              <span className="intro-qty">{qty}</span>
            </p>
          ))}
          <p className="intro-rule" aria-hidden />
          <p className="intro-total">
            <span className="intro-item">합계</span>
            <span className="intro-amount">₩{total.toLocaleString("ko-KR")}</span>
          </p>
          <p className="intro-thanks">이번 달 영수증, 한 번에 정리</p>
        </div>
      </div>
      <button
        className="intro-skip"
        onClick={(e) => {
          e.stopPropagation();
          finish();
        }}
      >
        건너뛰기
      </button>
    </div>
  );
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
