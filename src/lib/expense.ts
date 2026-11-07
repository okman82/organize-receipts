import type { Category } from "../../shared/receipt";
import type { Receipt } from "./store";

/** 계정과목 a receipt can be booked under in the 지출결의서. */
export const ACCOUNTS = ["접대비", "복리후생비", "여비교통비", "차량유지비", "통신비", "소모품비", "기타"] as const;
export type Account = (typeof ACCOUNTS)[number];

/** What the receipt can't tell: who was there, whether it was a business trip, whose car. Typed in by the user. */
export type Expense = {
  /** 거래처 동석 (one or more outsiders at the meal). */
  withClient?: boolean;
  /** 거래처명, required for 접대비. */
  client?: string;
  /** Spent on a business trip. */
  trip?: boolean;
  vehicle?: "법인" | "개인";
  carNo?: string;
  /** 주차 목적지. */
  destination?: string;
  /** 참석자 대표 and how many others ("옥ㅇㅇ 외 3명"). */
  lead?: string;
  others?: number;
  /** Chosen by hand, overriding the rule below. */
  account?: Account;
};

const MEALS: Category[] = ["식비", "카페·간식"];
const CAR: Category[] = ["주유·차량"];

export const isMeal = (c: Category | undefined) => c != null && MEALS.includes(c);
export const isCar = (c: Category | undefined) => c != null && CAR.includes(c);

/**
 * 계정과목 by the company rule:
 * 거래처 식사 → 접대비, 내부 식사 → 복리후생비, 출장 비용 → 여비교통비, 법인차량 → 차량유지비, 개인차량 → 여비교통비.
 * Null when the rule needs an answer the user hasn't given yet (whose car).
 */
export function suggestAccount(category: Category, e: Expense = {}): Account | null {
  if (isMeal(category) && e.withClient) return "접대비";
  if (e.trip) return "여비교통비";
  if (isMeal(category)) return "복리후생비";
  if (isCar(category)) return e.vehicle === "법인" ? "차량유지비" : e.vehicle === "개인" ? "여비교통비" : null;
  if (category === "교통" || category === "숙박") return "여비교통비";
  if (category === "통신") return "통신비";
  if (category === "사무용품") return "소모품비";
  return "기타";
}

export function accountOf(r: Receipt): Account | null {
  if (!r.data) return null;
  return r.expense?.account ?? suggestAccount(r.data.category, r.expense);
}

/** "옥ㅇㅇ 외 3명", or just the name when alone. */
export function attendees(e: Expense | undefined): string {
  const lead = e?.lead?.trim();
  if (!lead) return "";
  return e?.others ? `${lead} 외 ${e.others}명` : lead;
}

/** Things the 지출결의서 rules still need for this receipt. */
export function expenseIssues(r: Receipt): string[] {
  const d = r.data;
  if (!d) return [];
  const e = r.expense ?? {};
  const account = accountOf(r);
  const list: string[] = [];
  if (!account) list.push("법인/개인 차량 선택 필요");
  if (isMeal(d.category) && !e.lead?.trim()) list.push("참석 인원 기재 필요");
  if (account === "접대비" && !e.client?.trim()) list.push("접대비 거래처명 필요");
  if (isCar(d.category) && !e.carNo?.trim()) list.push("차량번호 필요");
  if (d.category === "통신" && !d.merchant) list.push("통신사명 확인 필요");
  return list;
}

const LEAD_KEY = "expense:lead";
const CAR_KEY = (v: string) => `expense:car:${v}`;

/** Last name typed as 참석자 대표, to prefill the next meal. */
export function rememberedLead(): string {
  return read(LEAD_KEY);
}
export function rememberLead(name: string): void {
  write(LEAD_KEY, name);
}
/** Last 차량번호 used for 법인/개인 차량. */
export function rememberedCar(vehicle: "법인" | "개인"): string {
  return read(CAR_KEY(vehicle));
}
export function rememberCar(vehicle: "법인" | "개인", carNo: string): void {
  write(CAR_KEY(vehicle), carNo);
}

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function write(key: string, value: string): void {
  try {
    if (value.trim()) localStorage.setItem(key, value.trim());
  } catch {
    /* not remembered: the next receipt starts blank */
  }
}

/** 하이패스 tolls go into the 지출결의서 as one line (총 이용건수 + 합계), not one per receipt. */
export function isHipass(r: Receipt): boolean {
  return /하이패스|hi-?pass|도로공사|통행료/i.test(`${r.data?.merchant ?? ""} ${r.memo ?? ""}`);
}

/** 적요 for the 지출결의서: 참석 인원, 거래처, 차량번호·목적지, 출장, then the user's memo. */
export function summaryLine(r: Receipt): string {
  const e = r.expense ?? {};
  const parts = [
    e.trip ? "출장" : "",
    attendees(e),
    e.client?.trim() ? `거래처 ${e.client.trim()}` : "",
    e.vehicle ? `${e.vehicle}차량` : "",
    e.carNo?.trim() ?? "",
    e.destination?.trim() ? `목적지 ${e.destination.trim()}` : "",
    r.memo?.trim() ?? "",
  ];
  return parts.filter(Boolean).join(", ");
}
