import { Capacitor } from "@capacitor/core";

/** True inside the installed Android app (Capacitor), false on the website. */
export const isNativeApp = Capacitor.isNativePlatform();

/** The app's pages are served from the device, so API calls go to the live site by full address. */
export const API_BASE = isNativeApp ? "https://organize-receipts.vercel.app" : "";
