import { useEffect, useRef } from "react";

/**
 * Makes the phone's back button close the topmost overlay (detail, crop editor, sheets…) instead of
 * leaving the app. While any overlay is open, one extra history entry sits on top; back pops it, we close
 * the top overlay, and re-add the entry if more overlays are still open. Closing an overlay any other way
 * removes the entry again once nothing is left open.
 */

type Entry = { close: () => void };

const stack: Entry[] = [];
let entryPushed = false;
/** popstate events caused by our own history.back(), to be ignored. */
let ownBacks = 0;

function pushEntry(): void {
  if (entryPushed) return;
  history.pushState({ overlay: true }, "");
  entryPushed = true;
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    if (ownBacks > 0) {
      ownBacks--;
      return;
    }
    if (!entryPushed) return;
    entryPushed = false;
    stack.pop()?.close();
    if (stack.length) pushEntry();
  });
}

/** While `active`, the back button calls `onClose` (for the most recently opened overlay first). */
export function useBackClose(active: boolean, onClose: () => void): void {
  const latest = useRef(onClose);
  latest.current = onClose;

  useEffect(() => {
    if (!active) return;
    const entry: Entry = { close: () => latest.current() };
    stack.push(entry);
    pushEntry();
    return () => {
      const i = stack.indexOf(entry);
      if (i < 0) return; // already closed by the back button
      stack.splice(i, 1);
      // Deferred so a close-and-reopen in the same tick (React StrictMode) keeps the entry.
      setTimeout(() => {
        if (stack.length || !entryPushed) return;
        entryPushed = false;
        ownBacks++;
        history.back();
      }, 0);
    };
  }, [active]);
}
