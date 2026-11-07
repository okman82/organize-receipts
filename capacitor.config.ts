import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.ogasa.receipts",
  appName: "영수증 정리",
  webDir: "dist",
  android: {
    // Photos are processed in the WebView; keep it from being throttled while the camera app is open.
    allowMixedContent: false,
  },
};

export default config;
