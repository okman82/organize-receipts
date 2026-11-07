import { renderForPrint } from "./image";
import { CAPTION_H, computeLayout, type PdfOptions } from "./layout";
import type { ReceiptWithImage } from "./store";

/** Print resolution for embedded photos: sharp enough for receipts, ~100–200 KB each. */
const DPI = 200;
const JPEG_QUALITY = 0.8;

/** Builds the receipt PDF entirely in the browser; nothing is uploaded. */
export async function buildPdf(
  receipts: ReceiptWithImage[],
  opts: PdfOptions,
  folderName: string,
  onProgress?: (done: number, total: number) => void,
): Promise<File> {
  const { jsPDF } = await import("jspdf");
  const layout = computeLayout(receipts, opts);
  const doc = new jsPDF({ orientation: opts.orientation, unit: "mm", format: "a4", compress: true });
  doc.setFontSize(7);
  doc.setTextColor(90);
  doc.setDrawColor(210);
  doc.setLineWidth(0.2);

  let done = 0;
  for (const [pageIndex, page] of layout.pages.entries()) {
    if (pageIndex > 0) doc.addPage();
    for (const p of page) {
      const r = receipts[p.index];
      const scale = Math.min(1, ((p.w / 25.4) * DPI) / r.width);
      const canvas = await renderForPrint(
        r.blob,
        Math.max(1, Math.round(r.width * scale)),
        Math.max(1, Math.round(r.height * scale)),
        opts.grayscale,
      );
      doc.addImage(canvas.toDataURL("image/jpeg", JPEG_QUALITY), "JPEG", p.x, p.y, p.w, p.h, undefined, "FAST");
      doc.rect(p.x, p.y, p.w, p.h);
      // The built-in PDF fonts have no Hangul glyphs, so captions stay ASCII: number, date, amount.
      if (opts.captions) doc.text(captionFor(r), p.x, p.y + p.h + CAPTION_H - 1.2, { maxWidth: p.w });
      onProgress?.(++done, receipts.length);
    }
  }
  return new File([doc.output("blob")], exportName(folderName, "pdf"), { type: "application/pdf" });
}

export function captionFor(r: ReceiptWithImage): string {
  const parts = [`#${r.seq}`];
  if (r.data?.date) parts.push(r.data.date);
  if (r.data?.total != null) parts.push(r.data.total.toLocaleString("en-US"));
  return parts.join("  ");
}

/** "{폴더명}-{오늘 날짜}.ext", e.g. "2026년 10월분-2026-10-20.xlsx" — shared by PDF, Excel and CSV.
 * A `kind` goes between the two ("2026년 10월분-정리표-2026-10-20.pdf") to tell same-type files apart. */
export function exportName(folderName: string, ext: string, kind?: string): string {
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return [fileSafe(folderName) || "영수증", kind, date].filter(Boolean).join("-") + `.${ext}`;
}

/** Strips characters that file systems or share targets reject. */
export function fileSafe(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, "").trim();
}
