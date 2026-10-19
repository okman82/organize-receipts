import { CATEGORIES } from "../../shared/constants";
import type { Receipt } from "./store";
import { fileSafe } from "./pdf";
import { findIssues } from "./validate";

const WON = "#,##0";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Builds the workbook entirely in the browser; nothing is uploaded. */
export async function buildExcel(receipts: Receipt[], folderName: string): Promise<File> {
  const XLSX = await import("xlsx");
  const rows = receipts.filter((r) => r.data).sort((a, b) => a.seq - b.seq);
  const issues = findIssues(rows);

  // 영수증: one row per receipt, with a SUM row at the bottom.
  const header = ["번호", "날짜", "시각", "가맹점", "사업자번호", "분류", "결제수단", "카드사", "공급가액", "부가세", "합계", "메모", "확인 필요"];
  const body = rows.map((r) => {
    const d = r.data!;
    const checks = [...(issues.get(r.id) ?? []), ...(d.note ? [d.note] : [])].join(" / ");
    return [r.seq, d.date, d.time, d.merchant, d.bizNo, d.category, d.payment, d.cardIssuer, d.supply, d.vat, d.total, r.memo ?? "", checks];
  });
  const receiptSheet = XLSX.utils.aoa_to_sheet([header, ...body]);
  const last = rows.length + 1;
  const sumRow = last + 1;
  XLSX.utils.sheet_add_aoa(receiptSheet, [["합계"]], { origin: `A${sumRow}` });
  for (const col of ["I", "J", "K"]) {
    receiptSheet[`${col}${sumRow}`] = { t: "n", f: `SUM(${col}2:${col}${last})` };
  }
  receiptSheet["!ref"] = `A1:M${sumRow}`;
  formatNumbers(receiptSheet, ["I", "J", "K"], 2, sumRow);
  formatDates(receiptSheet, "B", 2, last);
  receiptSheet["!cols"] = [6, 11, 7, 22, 14, 10, 9, 10, 11, 10, 11, 18, 30].map((wch) => ({ wch }));
  receiptSheet["!autofilter"] = { ref: `A1:M${last}` };

  // 품목: line items, keyed back to the receipt number.
  const itemRows = rows.flatMap((r) =>
    r.data!.items.map((i) => [r.seq, r.data!.date, r.data!.merchant, i.name, i.qty, i.unitPrice, i.amount]),
  );
  const itemSheet = XLSX.utils.aoa_to_sheet([["번호", "날짜", "가맹점", "품목", "수량", "단가", "금액"], ...itemRows]);
  formatNumbers(itemSheet, ["F", "G"], 2, itemRows.length + 1);
  formatDates(itemSheet, "B", 2, itemRows.length + 1);
  itemSheet["!cols"] = [6, 11, 22, 26, 6, 10, 11].map((wch) => ({ wch }));

  // 분류별 요약: live formulas, so edits made in Excel are reflected.
  const summary = XLSX.utils.aoa_to_sheet([["분류", "건수", "합계"], ...CATEGORIES.map((c) => [c])]);
  CATEGORIES.forEach((_, i) => {
    const row = i + 2;
    summary[`B${row}`] = { t: "n", f: `COUNTIF('영수증'!F2:F${last},A${row})` };
    summary[`C${row}`] = { t: "n", f: `SUMIF('영수증'!F2:F${last},A${row},'영수증'!K2:K${last})` };
  });
  const totalRow = CATEGORIES.length + 2;
  summary[`A${totalRow}`] = { t: "s", v: "전체" };
  summary[`B${totalRow}`] = { t: "n", f: `SUM(B2:B${totalRow - 1})` };
  summary[`C${totalRow}`] = { t: "n", f: `SUM(C2:C${totalRow - 1})` };
  summary["!ref"] = `A1:C${totalRow}`;
  formatNumbers(summary, ["C"], 2, totalRow);
  summary["!cols"] = [{ wch: 12 }, { wch: 8 }, { wch: 14 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, receiptSheet, "영수증");
  XLSX.utils.book_append_sheet(wb, itemSheet, "품목");
  XLSX.utils.book_append_sheet(wb, summary, "분류별 요약");
  const bytes = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new File([bytes], `영수증정리-${fileSafe(folderName) || new Date().toISOString().slice(0, 10)}.xlsx`, { type: XLSX_MIME });
}

function formatNumbers(sheet: Record<string, unknown>, cols: string[], from: number, to: number): void {
  for (const col of cols) {
    for (let row = from; row <= to; row++) {
      const cell = sheet[`${col}${row}`] as { z?: string } | undefined;
      if (cell) cell.z = WON;
    }
  }
}

/** Turns "YYYY-MM-DD" text cells into real Excel dates so sorting and filtering work. */
function formatDates(sheet: Record<string, unknown>, col: string, from: number, to: number): void {
  for (let row = from; row <= to; row++) {
    const cell = sheet[`${col}${row}`] as { t: string; v: unknown; z?: string } | undefined;
    const m = typeof cell?.v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(cell.v) : null;
    if (!cell || !m) continue;
    cell.t = "n";
    cell.v = (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86_400_000;
    cell.z = "yyyy-mm-dd";
  }
}
