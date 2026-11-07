import { rotateImage } from "./image";
import type { ReceiptStore, ReceiptWithImage } from "./store";

export function confirmReextract(r: ReceiptWithImage): boolean {
  return r.status !== "done" || confirm(`#${r.seq}을 다시 인식하면 직접 고친 내용이 덮어써집니다. 계속할까요?`);
}

export function photoFile(r: ReceiptWithImage): File {
  const date = r.data?.date ? `-${r.data.date}` : "";
  return new File([r.blob], `receipt-${r.seq}${date}.jpg`, { type: "image/jpeg" });
}

/** Turns the photo 90° clockwise and remembers it, so a later re-crop keeps the orientation. */
export async function rotateQuarter(store: ReceiptStore, r: ReceiptWithImage): Promise<void> {
  await store.replaceImage(r.id, await rotateImage(r.blob, 90), { rotation: ((r.rotation ?? 0) + 90) % 360 });
}
