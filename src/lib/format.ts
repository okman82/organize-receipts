import type { ReceiptData } from "../../shared/receipt";

export function emptyData(): ReceiptData {
  return {
    isReceipt: true,
    date: null,
    time: null,
    merchant: null,
    bizNo: null,
    category: "기타",
    payment: "카드",
    cardIssuer: null,
    supply: null,
    vat: null,
    total: null,
    items: [],
    note: null,
    corners: [],
    rotation: "0",
  };
}

export function won(n: number | null | undefined): string {
  return n == null ? "" : n.toLocaleString("ko-KR");
}

/** Parses "12,300원" / "-500" into an integer; empty → null. */
export function parseWon(text: string): number | null {
  const cleaned = text.replace(/[^\d-]/g, "");
  if (cleaned === "" || cleaned === "-") return null;
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : null;
}
