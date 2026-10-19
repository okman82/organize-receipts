import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/** Serves /api/extract and /api/info from server/handler.ts during `npm run dev`, so one command runs everything. */
function extractApi(): Plugin {
  return {
    name: "extract-api",
    configureServer(server) {
      server.middlewares.use("/api/extract", async (req, res) => {
        const { handleExtract } = await server.ssrLoadModule("/server/handler.ts");
        await handleExtract(req, res);
      });
      server.middlewares.use("/api/info", async (req, res) => {
        const { handleInfo } = await server.ssrLoadModule("/server/handler.ts");
        handleInfo(req, res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Expose ANTHROPIC_API_KEY etc. from .env to the dev API (never to the browser bundle).
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));

  return {
    plugins: [
      react(),
      extractApi(),
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: ["icon.svg"],
        manifest: {
          name: "영수증 정리",
          short_name: "영수증",
          description: "영수증을 찍으면 표로 정리하고 PDF로 모아줍니다.",
          lang: "ko",
          theme_color: "#0f766e",
          background_color: "#f6f5f1",
          display: "standalone",
          start_url: "/",
          icons: [
            { src: "icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: { navigateFallbackDenylist: [/^\/api\//] },
      }),
    ],
  };
});
