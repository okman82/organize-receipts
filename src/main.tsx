import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import { isNativeApp } from "./lib/platform";
import "./index.css";

// The offline cache would otherwise keep serving the previous build until a second reload. Check for a new
// build at start and whenever the app comes back to the foreground; "autoUpdate" reloads once it's active.
// The installed app ships its files with it; the offline cache is only for the website.
if (!isNativeApp) registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => void registration.update().catch(() => {});
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check());
    setInterval(check, 30 * 60_000);
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
