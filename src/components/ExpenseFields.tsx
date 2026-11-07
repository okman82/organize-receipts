import {
  ACCOUNTS,
  accountOf,
  isCar,
  isMeal,
  rememberCar,
  rememberedCar,
  rememberedLead,
  rememberLead,
  suggestAccount,
  type Account,
  type Expense,
} from "../lib/expense";
import type { ReceiptStore, ReceiptWithImage } from "../lib/store";

type Props = { receipt: ReceiptWithImage; store: ReceiptStore };

/** 지출결의서 details the photo can't tell: 계정과목 and what the company rules ask to write down with it. */
export function ExpenseFields({ receipt: r, store }: Props) {
  const d = r.data!;
  const e = r.expense ?? {};
  const set = (patch: Partial<Expense>) => store.update(r.id, { expense: { ...e, ...patch } });
  const meal = isMeal(d.category);
  const car = isCar(d.category) || /주차/.test(d.merchant ?? "");
  const parking = /주차/.test(d.merchant ?? "");
  const suggested = suggestAccount(d.category, e);
  const account = accountOf(r);

  const chooseVehicle = (vehicle: "법인" | "개인") =>
    set({ vehicle, carNo: e.carNo?.trim() ? e.carNo : rememberedCar(vehicle) });

  return (
    <section className="expense">
      <h3 className="items-title">지출결의</h3>
      <div className="chips">
        {meal && (
          <Chip on={!!e.withClient} onClick={() => set({ withClient: !e.withClient })}>
            거래처 동석
          </Chip>
        )}
        <Chip on={!!e.trip} onClick={() => set({ trip: !e.trip })}>
          출장
        </Chip>
        {car && (
          <>
            <Chip on={e.vehicle === "법인"} onClick={() => chooseVehicle("법인")}>
              법인차량
            </Chip>
            <Chip on={e.vehicle === "개인"} onClick={() => chooseVehicle("개인")}>
              개인차량
            </Chip>
          </>
        )}
      </div>

      <div className="fields">
        <label className="field wide">
          <span>계정과목{!e.account && suggested ? " (자동)" : ""}</span>
          <select
            value={e.account ?? ""}
            onChange={(ev) => set({ account: (ev.target.value || undefined) as Account | undefined })}
          >
            <option value="">{suggested ? `자동: ${suggested}` : "자동: 차량 구분을 골라 주세요"}</option>
            {ACCOUNTS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>

        {meal && (
          <>
            <label className="field">
              <span>참석자 대표</span>
              <input
                value={e.lead ?? ""}
                placeholder={rememberedLead() || "이름"}
                onFocus={() => !e.lead && rememberedLead() && set({ lead: rememberedLead() })}
                onChange={(ev) => set({ lead: ev.target.value })}
                onBlur={(ev) => rememberLead(ev.target.value)}
              />
            </label>
            <label className="field">
              <span>외 인원(명)</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={e.others ?? ""}
                placeholder="0"
                onChange={(ev) => set({ others: ev.target.value === "" ? undefined : Math.max(0, Number(ev.target.value)) })}
              />
            </label>
          </>
        )}

        {(account === "접대비" || e.withClient) && (
          <label className="field wide">
            <span>거래처명</span>
            <input value={e.client ?? ""} onChange={(ev) => set({ client: ev.target.value })} />
          </label>
        )}

        {car && (
          <label className={parking ? "field" : "field wide"}>
            <span>차량번호</span>
            <input
              value={e.carNo ?? ""}
              placeholder="12가 3456"
              onChange={(ev) => set({ carNo: ev.target.value })}
              onBlur={(ev) => e.vehicle && rememberCar(e.vehicle, ev.target.value)}
            />
          </label>
        )}
        {parking && (
          <label className="field">
            <span>목적지</span>
            <input value={e.destination ?? ""} onChange={(ev) => set({ destination: ev.target.value })} />
          </label>
        )}
      </div>
      {parking && e.vehicle === "개인" && <p className="hint">자차 주차비는 자동차등록증을 함께 제출하세요.</p>}
    </section>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={on ? "chip on" : "chip"} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}
