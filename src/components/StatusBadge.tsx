import type { Receipt } from "../lib/store";

const LABEL: Record<Receipt["status"], string> = {
  new: "대기",
  extracting: "인식 중",
  done: "완료",
  error: "실패",
};

export function StatusBadge({ receipt }: { receipt: Receipt }) {
  // A failure that will be retried automatically isn't final yet.
  const waiting = receipt.status === "error" && Boolean(receipt.retry);
  return (
    <span className={waiting ? "badge waiting" : `badge ${receipt.status}`}>
      {receipt.status === "extracting" && <span className="spinner" aria-hidden />}
      {waiting ? "재시도 대기" : LABEL[receipt.status]}
    </span>
  );
}
