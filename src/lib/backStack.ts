import { App } from "@capacitor/app";
import { useEffect, useRef } from "react";
import { isNativeApp } from "./platform";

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

/**
 * Android app: the system back button would otherwise close the app from any screen. Taking it over,
 * back closes the topmost overlay first (same path as the browser's back); on the main screen a first
 * press only warns, and a second press within 2 seconds leaves the app.
 */
const EXIT_WINDOW_MS = 2000;
let lastBackAt = 0;

if (isNativeApp) {
  void App.addListener("backButton", () => {
    if (entryPushed) {
      history.back(); // popstate above closes the top overlay
      return;
    }
    const top = stack.pop();
    if (top) {
      top.close();
      return;
    }
    const now = Date.now();
    if (now - lastBackAt < EXIT_WINDOW_MS) {
      void App.exitApp();
      return;
    }
    lastBackAt = now;
    showHint("뒤로 버튼을 한 번 더 누르면 앱이 종료됩니다.");
  });
}

/** A short notice outside React (the back handler runs outside any component). */
function showHint(text: string): void {
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.textContent = text;
  document.body.append(el);
  setTimeout(() => el.remove(), EXIT_WINDOW_MS);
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
