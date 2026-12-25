"use client";

import { useActionState, useState } from "react";
import { wizardButton, wizardError, wizardInput, wizardLabel, wizardLink } from "@/components/setup/wizard";
import { longDate } from "@/lib/dates";
import { keepForm } from "@/lib/keep-form";
import type { UnitBalance } from "@/lib/setup/dues";
import { saveUnitBalances } from "../actions";

/** One line per unit: an amount, and whether it was owed or paid ahead. */
export function BalancesForm({ units, asOf, today }: { units: UnitBalance[]; asOf: string; today: string }) {
  const [state, action, pending] = useActionState(saveUnitBalances, null);
  const [date, setDate] = useState(asOf);
  const [changing, setChanging] = useState(false);
  const showDate = changing || state?.field === "as_of";
  return (
    <form onSubmit={keepForm(action)} className="space-y-5">
      <ul className="divide-y divide-line rounded-lg border border-line px-4">
        {units.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
            <label htmlFor={`balance-${u.id}`} className="min-w-0 break-words text-[15px] font-semibold text-ink">{u.label}</label>
            {u.locked ? (
              <span className="figures text-right text-[14px] text-ink">
                ${u.amount || "0.00"} {u.credit ? "credit" : "owed"}
                <span className="block text-[12px] text-mute">Imported or already paid toward</span>
              </span>
            ) : (
              <div className="flex shrink-0 items-center gap-2">
                <div className="relative w-32">
                  <span aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 mt-[3px] -translate-y-1/2 text-[16px] text-mute">$</span>
                  <input
                    id={`balance-${u.id}`}
                    name={`balance:${u.id}`}
                    defaultValue={u.amount}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    aria-invalid={state?.field === u.id ? true : undefined}
                    className={`${wizardInput} pl-8 tabular-nums`}
                  />
                </div>
                <div className="w-[104px]">
                  <select name={`kind:${u.id}`} defaultValue={u.credit ? "credit" : "owed"} aria-label={`${u.label}: owed or credit`} className={`${wizardInput}`}>
                    <option value="owed">owed</option>
                    <option value="credit">credit</option>
                  </select>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <input type="hidden" name="as_of" value={date} />
      {showDate ? (
        <div>
          <label htmlFor="as-of" className={wizardLabel}>Balances as of</label>
          <input id="as-of" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} aria-invalid={state?.field === "as_of" ? true : undefined} className={wizardInput} />
          <p className="mt-1.5 text-[13px] text-mute">Only what was owed by this day. Walkup adds everything after it.</p>
        </div>
      ) : (
        <p className="flex flex-wrap items-center gap-x-3 text-[14px] text-ink">
          <span>Balances as of <strong className="font-semibold">{longDate(date)}</strong></span>
          <button type="button" onClick={() => setChanging(true)} className={wizardLink}>Change</button>
        </p>
      )}
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>{pending ? "Saving…" : "Save balances"}</button>
    </form>
  );
}
