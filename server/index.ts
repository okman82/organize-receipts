// Production server: serves the built app from dist/ and the /api/extract endpoint.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serverProvider } from "./extract.js";
import { handleExtract, handleInfo } from "./handler.js";
import { handleShare } from "./share.js";

const DIST = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
const PORT = Number(process.env.PORT ?? 8787);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

if (!existsSync(DIST)) {
  console.error("dist/ 폴더가 없습니다. 먼저 npm run build를 실행하세요.");
  process.exit(1);
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/api/extract") return void handleExtract(req, res);
  if (url.pathname === "/api/info") return handleInfo(req, res);
  if (url.pathname === "/api/share") return void handleShare(req, res);

  let file = normalize(join(DIST, decodeURIComponent(url.pathname)));
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
  res.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`영수증 정리 앱: http://localhost:${PORT} (서버 기본 엔진: ${serverProvider() ?? "없음 — 앱 설정의 키 사용"})`));
