import { won } from "./format";
import { exportName } from "./pdf";
import { accountOf } from "./expense";
import type { Receipt } from "./store";

/**
 * The 정리표 as a PDF — the one table format every app accepts when shared from a phone (Android Chrome
 * won't share .xlsx, and messengers turn shared .csv files into a bare file name).
 *
 * The PDF fonts built into jsPDF have no Hangul, so each page is drawn on a canvas with the page's own
 * font and embedded as an image.
 */

// A4 portrait at 150 dpi.
const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN = 80;
const ROW_H = 46;
const FONT = '"Pretendard Variable", Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';

type Column = { title: string; width: number; align: "left" | "right"; value: (r: Receipt) => string };

const COLUMNS: Column[] = [
  { title: "번호", width: 70, align: "right", value: (r) => String(r.seq) },
  { title: "날짜", width: 150, align: "left", value: (r) => r.data?.date ?? "" },
  { title: "가맹점", width: 300, align: "left", value: (r) => r.data?.merchant ?? "" },
  { title: "계정과목", width: 120, align: "left", value: (r) => accountOf(r) ?? "" },
  { title: "결제", width: 90, align: "left", value: (r) => r.data?.payment ?? "" },
  { title: "공급가액", width: 120, align: "right", value: (r) => won(r.data?.supply) },
  { title: "부가세", width: 100, align: "right", value: (r) => won(r.data?.vat) },
  { title: "합계", width: 130, align: "right", value: (r) => won(r.data?.total) },
];

export async function buildSheetPdf(receipts: Receipt[], folderName: string): Promise<File> {
  const rows = receipts.filter((r) => r.data).sort((a, b) => a.seq - b.seq);
  await document.fonts?.load(`700 24px ${FONT}`).catch(() => undefined);
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });

  const firstRows = Math.floor((PAGE_H - MARGIN * 2 - 230) / ROW_H);
  const nextRows = Math.floor((PAGE_H - MARGIN * 2 - 80) / ROW_H);
  const pages: Receipt[][] = [rows.slice(0, firstRows)];
  for (let i = firstRows; i < rows.length; i += nextRows) pages.push(rows.slice(i, i + nextRows));

  const totals = {
    supply: rows.reduce((s, r) => s + (r.data!.supply ?? 0), 0),
    vat: rows.reduce((s, r) => s + (r.data!.vat ?? 0), 0),
    total: rows.reduce((s, r) => s + (r.data!.total ?? 0), 0),
  };

  pages.forEach((pageRows, index) => {
    const canvas = document.createElement("canvas");
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.fillStyle = "#1c1b19";
    let y = MARGIN;

    if (index === 0) {
      ctx.font = `800 44px ${FONT}`;
      ctx.fillText(folderName || "영수증 정리", MARGIN, y + 40);
      ctx.font = `500 24px ${FONT}`;
      ctx.fillStyle = "#5d5a53";
      ctx.fillText(`영수증 ${rows.length}장 · 합계 ${won(totals.total)}원`, MARGIN, y + 90);
      y += 150;
    }

    y = drawRow(ctx, y, COLUMNS.map((c) => c.title), { header: true });
    for (const r of pageRows) y = drawRow(ctx, y, COLUMNS.map((c) => c.value(r)));
    if (index === pages.length - 1) {
      drawRow(ctx, y, ["", "합계", "", "", "", won(totals.supply), won(totals.vat), won(totals.total)], { total: true });
    }

    ctx.font = `400 20px ${FONT}`;
    ctx.fillStyle = "#8e8a81";
    ctx.textAlign = "right";
    ctx.fillText(`${index + 1} / ${pages.length}`, PAGE_W - MARGIN, PAGE_H - MARGIN / 2);
    ctx.textAlign = "left";

    if (index > 0) doc.addPage();
    doc.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, 210, 297, undefined, "FAST");
  });

  return new File([doc.output("blob")], exportName(folderName, "pdf", "정리표"), { type: "application/pdf" });
}

function drawRow(
  ctx: CanvasRenderingContext2D,
  y: number,
  cells: string[],
  style: { header?: boolean; total?: boolean } = {},
): number {
  const tableW = COLUMNS.reduce((s, c) => s + c.width, 0);
  if (style.header || style.total) {
    ctx.fillStyle = style.header ? "#efede7" : "#d8efec";
    ctx.fillRect(MARGIN, y, tableW, ROW_H);
  }
  ctx.font = `${style.header || style.total ? 700 : 400} 22px ${FONT}`;
  ctx.fillStyle = "#1c1b19";
  let x = MARGIN;
  COLUMNS.forEach((col, i) => {
    const text = fit(ctx, cells[i] ?? "", col.width - 20);
    ctx.textAlign = col.align;
    ctx.fillText(text, col.align === "right" ? x + col.width - 10 : x + 10, y + ROW_H / 2 + 8);
    x += col.width;
  });
  ctx.textAlign = "left";
  ctx.strokeStyle = "#e2dfd7";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN, y + ROW_H + 0.5);
  ctx.lineTo(MARGIN + tableW, y + ROW_H + 0.5);
  ctx.stroke();
  return y + ROW_H;
}

/** Shortens text with "…" to fit the column. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}
