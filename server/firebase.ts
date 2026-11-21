// Cloud Functions entry: Firebase Hosting forwards /api/** here (see firebase.json).
// It holds no AI key: every request carries the user's own engine and key from their device.
import { onRequest } from "firebase-functions/v2/https";
import { infoBody, runExtract } from "./handler.js";

/** The installed Android app (Capacitor) loads its pages from https://localhost and calls us cross-origin. */
// Users bring their own key; ignore any AI key still attached to the service from earlier setups.
process.env.USER_KEYS_ONLY = "1";

const APP_ORIGINS = new Set(["https://localhost", "capacitor://localhost"]);

export const api = onRequest(
  {
    region: "asia-northeast3",
    memory: "512MiB",
    timeoutSeconds: 120,
    maxInstances: 3,
    invoker: "public",
  },
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("origin");
    if (origin && APP_ORIGINS.has(origin)) {
      res.set("Access-Control-Allow-Origin", origin);
      res.set("Vary", "Origin");
      res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.set("Access-Control-Allow-Headers", "Content-Type");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    if (req.path.endsWith("/info")) {
      res.json(infoBody());
      return;
    }
    if (req.path.endsWith("/extract")) {
      if (req.method !== "POST") {
        res.status(405).json({ error: "POST만 지원합니다." });
        return;
      }
      // Functions has already consumed the stream; the untouched bytes are on rawBody.
      const { status, body } = await runExtract(req.rawBody.toString("utf8"));
      res.status(status).json(body);
      return;
    }
    res.status(404).json({ error: "없는 주소입니다." });
  },
);
