import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { blobToBase64 } from "./image";
import { isNativeApp } from "./platform";

/**
 * Hand files to the OS share sheet (KakaoTalk, mail, Drive, …) or save them locally.
 * Files go straight from this device to the app the user picks — never through our server.
 *
 * On the website this goes through Chrome's Web Share, which on Android only passes PDF, images, audio,
 * video and text. In the installed app it uses Android's own share sheet, which takes any file (Excel too).
 */

export type ShareResult = "shared" | "cancelled" | "needs-tap" | "refused" | "unsupported" | { error: string };

/** Whether this browser can share a file of this type, directly or as a generic file (needs HTTPS). */
export function canShareFile(name: string, type: string): boolean {
  if (isNativeApp) return true;
  const sample = new File([], name, { type });
  return Boolean(shareable([sample]));
}

/**
 * Opens the share sheet. Call it straight from a tap handler with the file already built: browsers only
 * allow sharing for a few seconds after a tap, so nothing slow may run before it.
 */
export async function shareFiles(files: File[]): Promise<ShareResult> {
  if (isNativeApp) return shareNative(files);
  const payload = shareable(files);
  if (!payload) return "unsupported";
  const tapStillValid = userActivation()?.isActive;
  try {
    // Files only: with a title or text alongside, KakaoTalk and others send just the text and drop the file.
    await navigator.share({ files: payload });
    return "shared";
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    // Chrome uses NotAllowedError both for a tap that expired and for a file type it won't share (Android
    // allows only PDF, images, audio, video and text). If the tap was still valid, it's the file type.
    if (e instanceof DOMException && e.name === "NotAllowedError") return tapStillValid ? "refused" : "needs-tap";
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Files in a form this browser will share. Android only shares an allow-listed set of types, so a type it
 * refuses (some versions refuse .xlsx) is retried as a generic file with the same name.
 */
function shareable(files: File[]): File[] | null {
  if (typeof navigator.canShare !== "function") return null;
  try {
    if (navigator.canShare({ files })) return files;
    const generic = files.map((f) => new File([f], f.name, { type: "application/octet-stream" }));
    return navigator.canShare({ files: generic }) ? generic : null;
  } catch {
    return null;
  }
}

/** Android share sheet: write the files to the app's cache, then hand their URIs to the chosen app. */
async function shareNative(files: File[]): Promise<ShareResult> {
  try {
    const uris = await Promise.all(files.map((f) => writeFile(f, Directory.Cache)));
    await Share.share({ files: uris });
    return "shared";
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return /cancel/i.test(message) ? "cancelled" : { error: message };
  }
}

async function writeFile(file: File, directory: Directory): Promise<string> {
  const { uri } = await Filesystem.writeFile({ path: file.name, data: await blobToBase64(file), directory, recursive: true });
  return uri;
}

function userActivation(): { isActive: boolean } | undefined {
  return (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
}

/** Address people should open; the live site even when shared from a local dev copy. */
const APP_URL = "https://organize-receipts.vercel.app";

/** Shares a link to the app itself (see shareLink). */
export function shareApp(): Promise<"shared" | "copied" | "cancelled" | "failed"> {
  return shareLink({ title: "영수증 정리", text: "영수증을 찍으면 날짜·가맹점·금액을 정리하고 PDF·엑셀로 만들어 주는 앱", url: APP_URL });
}

/**
 * Shares a link. Uses the share sheet where there is one, otherwise copies the link.
 * Returns what happened so the caller can say so.
 */
export async function shareLink(data: { title: string; text: string; url: string }): Promise<"shared" | "copied" | "cancelled" | "failed"> {
  if (isNativeApp) {
    try {
      await Share.share(data);
      return "shared";
    } catch {
      return "cancelled";
    }
  }
  if (typeof navigator.share === "function") {
    try {
      await navigator.share(data);
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // Fall through to copying.
    }
  }
  try {
    await navigator.clipboard.writeText(data.url);
    return "copied";
  } catch {
    return "failed";
  }
}

/**
 * "saved": written to the phone's Documents folder (app). "picked": that wasn't allowed, so the share sheet
 * opened for the user to choose where to keep it. "downloaded": handed to the browser's own download.
 */
export async function saveFile(file: File): Promise<"saved" | "picked" | "downloaded"> {
  // In the app there are no browser downloads: write to the phone's Documents folder, or let the user
  // pick where to keep it from the share sheet if that isn't allowed.
  if (isNativeApp) {
    try {
      await writeFile(file, Directory.Documents);
      return "saved";
    } catch {
      await shareNative([file]);
      return "picked";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}
