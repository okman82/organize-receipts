import { z } from "zod";
import { CATEGORIES, PAYMENTS } from "./constants.js";

export const ReceiptItemSchema = z.object({
  name: z.string().describe("품목명"),
  qty: z.number().nullable().describe("수량"),
  unitPrice: z.number().int().nullable().describe("단가(원)"),
  amount: z.number().int().nullable().describe("금액(원)"),
});

export const ReceiptDataSchema = z.object({
  isReceipt: z.boolean().describe("이미지가 영수증이면 true"),
  date: z.string().nullable().describe("거래일 YYYY-MM-DD"),
  time: z.string().nullable().describe("거래시각 HH:MM (24시간)"),
  merchant: z.string().nullable().describe("가맹점(상호)명"),
  bizNo: z.string().nullable().describe("사업자등록번호 000-00-00000"),
  category: z.enum(CATEGORIES).describe("지출 분류"),
  payment: z.enum(PAYMENTS).describe("결제수단"),
  cardIssuer: z.string().nullable().describe("카드사 이름 (카드 결제일 때)"),
  supply: z.number().int().nullable().describe("공급가액(원)"),
  vat: z.number().int().nullable().describe("부가세(원)"),
  total: z.number().int().nullable().describe("합계/결제금액(원)"),
  items: z.array(ReceiptItemSchema).describe("구매 품목"),
  note: z.string().nullable().describe("읽기 어려웠던 부분 등 확인이 필요한 사항"),
  corners: z
    .array(z.object({ x: z.number().int(), y: z.number().int() }))
    .describe("주된 영수증 종이의 네 꼭짓점. 왼쪽 위, 오른쪽 위, 오른쪽 아래, 왼쪽 아래 순서. 사진 기준 0~1000"),
  rotation: z
    .enum(["0", "90", "180", "270"])
    .describe("글자가 똑바로 읽히려면 이미지를 시계 방향으로 돌려야 하는 각도"),
});

export type ReceiptItem = z.infer<typeof ReceiptItemSchema>;
export type ReceiptData = z.infer<typeof ReceiptDataSchema>;
export type Category = (typeof CATEGORIES)[number];
export type Payment = (typeof PAYMENTS)[number];

export const PROVIDERS = ["gemini", "claude", "openai"] as const;
export type Provider = (typeof PROVIDERS)[number];

/** The user's own AI engine and key, kept on their device and sent with each request (never stored on the server). */
export type EngineConfig = {
  provider: Provider;
  apiKey: string;
  /** Empty: the engine's default. */
  model?: string;
};

export type ExtractRequest = {
  image: string;
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  /** Pixel size of the photo, so the AI can place the corners (and pixel answers can be converted). */
  width?: number;
  height?: number;
  engine?: EngineConfig;
  /** Settings' "연결 확인": only prove the key works (Gemini skips reading the image entirely). */
  checkOnly?: boolean;
};
export type ExtractResponse =
  | { data: ReceiptData }
  | { ok: true }
  /** `detail`: the AI company's own message (key masked), sent back for "연결 확인" failures. */
  | { error: string; detail?: string };

/** One receipt as a viewer of a shared folder sees it: the 지출결의서 line, no photo. */
export type SharedRow = {
  seq: number;
  date: string | null;
  merchant: string | null;
  account: string | null;
  /** 내역: attendees, 거래처, car number, memo. */
  memo: string | null;
  payment: string | null;
  total: number | null;
};

/** A folder published for read-only viewing. */
export type SharedFolder = {
  name: string;
  /** 잔고 = startBalance + every deposit; null when the folder has none. */
  balance: number | null;
  /** 처음 잔고. */
  startBalance?: number | null;
  /** 입금 현황: money added to the 잔고. */
  deposits?: { date: string; amount: number; memo: string }[];
  rows: SharedRow[];
  updatedAt: number;
};
