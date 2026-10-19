import type { Receipt } from "../lib/store";

const LABEL: Record<Receipt["status"], string> = {
  new: "대기",
  extracting: "인식 중",
  done: "완료",
  error: "실패",
};

export function StatusBadge({ receipt }: { receipt: Receipt }) {
  return (
    <span className={`badge ${receipt.status}`}>
      {receipt.status === "extracting" && <span className="spinner" aria-hidden />}
      {LABEL[receipt.status]}
    </span>
  );
}
