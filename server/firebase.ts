// Cloud Functions entry: Firebase Hosting forwards /api/** here (see firebase.json).
import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/v2/https";
import { infoBody, runExtract } from "./handler";

/** Stored in Secret Manager (`firebase functions:secrets:set GEMINI_API_KEY`), exposed as process.env. */
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

/** The installed Android app (Capacitor) loads its pages from https://localhost and calls us cross-origin. */
const APP_ORIGINS = new Set(["https://localhost", "capacitor://localhost"]);

export const api = onRequest(
  {
    region: "asia-northeast3",
    secrets: [GEMINI_API_KEY],
    memory: "512MiB",
    timeoutSeconds: 120,
    maxInstances: 3,
    invoker: "public",
  },
  async (req, res) => {
    process.env.EXTRACT_PROVIDER ||= "gemini";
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
