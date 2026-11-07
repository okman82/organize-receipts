import { expenseIssues } from "./expense";
import type { Receipt } from "./store";

/** Problems worth a second look before the sheet is exported. */
export function findIssues(receipts: Receipt[]): Map<string, string[]> {
  const issues = new Map<string, string[]>();
  const seen = new Map<string, number>();

  for (const r of receipts) {
    const d = r.data;
    if (!d) continue;
    const list: string[] = [];
    if (!d.isReceipt) list.push("영수증이 아닌 것 같음");
    if (d.total == null) list.push("합계 없음");
    if (!d.date) list.push("날짜 없음");
    if (d.total != null && d.supply != null && d.vat != null && Math.abs(d.supply + d.vat - d.total) > 1)
      list.push("공급가+부가세 ≠ 합계");
    const amounts = d.items.map((i) => i.amount);
    if (d.total != null && amounts.length > 0 && amounts.every((a) => a != null)) {
      const sum = amounts.reduce<number>((s, a) => s + (a ?? 0), 0);
      if (Math.abs(sum - d.total) > 1) list.push(`품목 합 ${sum.toLocaleString()} ≠ 합계`);
    }
    if (d.date && d.merchant && d.total != null) {
      const key = `${d.date}|${d.merchant.replace(/\s/g, "")}|${d.total}`;
      const other = seen.get(key);
      if (other !== undefined) list.push(`#${other}과 중복 의심`);
      else seen.set(key, r.seq);
    }
    list.push(...expenseIssues(r));
    if (list.length) issues.set(r.id, list);
  }
  return issues;
}
