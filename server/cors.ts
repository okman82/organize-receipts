import type { IncomingMessage, ServerResponse } from "node:http";

/** The installed Android app (Capacitor) loads its pages from https://localhost and calls the API cross-origin. */
const APP_ORIGINS = new Set(["https://localhost", "capacitor://localhost"]);

type Handler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

/** Lets the Android app call `handler`, and answers its CORS preflight. */
export function withAppCors(handler: Handler): Handler {
  return (req, res) => {
    const origin = req.headers.origin;
    if (origin && APP_ORIGINS.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }
    return handler(req, res);
  };
}
