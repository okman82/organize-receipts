/**
 * Hand files to the OS share sheet (KakaoTalk, mail, Drive, …) or save them locally.
 * Files go straight from this device to the app the user picks — never through our server.
 */

export type ShareResult = "shared" | "cancelled" | "needs-tap" | "unsupported";

/** Whether this browser can share a file of this type (Web Share needs HTTPS or localhost). */
export function canShareFile(name: string, type: string): boolean {
  try {
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([], name, { type })] });
  } catch {
    return false;
  }
}

export async function shareFiles(files: File[], title: string): Promise<ShareResult> {
  if (typeof navigator.canShare !== "function" || !navigator.canShare({ files })) return "unsupported";
  try {
    await navigator.share({ files, title });
    return "shared";
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    // The browser only allows share() right after a tap; slow file generation can outlast that window.
    if (e instanceof DOMException && e.name === "NotAllowedError") return "needs-tap";
    throw e;
  }
}

export function saveFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
