"use client";

import { useActionState, useState } from "react";
import { wizardButton, wizardError, wizardInput, wizardLabel, wizardLink } from "@/components/setup/wizard";
import { keepForm } from "@/lib/keep-form";
import { EVERY, monthLabel, type PlanFrequency } from "@/lib/setup/dues";
import { saveDuesAmounts } from "./actions";

export interface UnitDues {
  id: string;
  label: string;
  amount: string;
  /** Null when the unit has no plan yet. */
  frequency: PlanFrequency | null;
}

/** Screen 1: one amount for everyone, unless units differ. */
export function AmountForm({ units, months, thisMonth }: { units: UnitDues[]; months: string[]; thisMonth: string }) {
  const planned = units.filter((u) => u.frequency);
  const uneven = planned.length > 0 && (planned.length < units.length || planned.some((u) => u.amount !== planned[0].amount || u.frequency !== planned[0].frequency));
  const [state, action, pending] = useActionState(saveDuesAmounts, null);
  const [different, setDifferent] = useState(uneven);
  const [amount, setAmount] = useState(uneven ? "" : (planned[0]?.amount ?? ""));
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(units.map((u) => [u.id, u.amount])));
  const [frequency, setFrequency] = useState<PlanFrequency>(planned[0]?.frequency ?? "monthly");
  // Until the board picks one schedule for everyone, each unit keeps its own.
  const [oneSchedule, setOneSchedule] = useState(false);
  const [month, setMonth] = useState("");
  const [changing, setChanging] = useState(false);

  const often = (u: UnitDues) => (oneSchedule || !u.frequency ? frequency : u.frequency);
  const mixed = different && new Set(units.map(often)).size > 1;
  const someNew = planned.length < units.length;
  const bad = (field: string) => (state?.field === field ? true : undefined);

  return (
    <form onSubmit={keepForm(action)} className="space-y-5">
      <input type="hidden" name="mode" value={different ? "different" : "same"} />
      <input type="hidden" name="frequency" value={frequency} />
      <input type="hidden" name="start_month" value={month} />
      {different ? (
        <ul className="divide-y divide-line rounded-lg border border-line px-4">
          {units.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-3 py-2.5">
              <label htmlFor={`amount-${u.id}`} className="min-w-0 break-words text-[15px] font-semibold text-ink">{u.label}</label>
              <div className="flex shrink-0 items-center gap-2">
                <Dollars id={`amount-${u.id}`} name={`amount:${u.id}`} value={amounts[u.id] ?? ""} onChange={(v) => setAmounts({ ...amounts, [u.id]: v })} invalid={bad(u.id)} className="w-32" />
                <span className="w-[68px] text-[13px] text-mute">{EVERY[often(u)].per}</span>
              </div>
              <input type="hidden" name={`frequency:${u.id}`} value={often(u)} />
            </li>
          ))}
        </ul>
      ) : (
        <div>
          <label htmlFor="amount" className={wizardLabel}>Each unit pays</label>
          <div className="flex items-center gap-3">
            <Dollars id="amount" name="amount" value={amount} onChange={setAmount} invalid={bad("amount")} className="flex-1" />
            <span className="text-[15px] text-ink">{EVERY[frequency].per}</span>
          </div>
        </div>
      )}
      {units.length > 1 ? (
        <button
          type="button"
          onClick={() => {
            // Start from what was typed, so only the exceptions need changing.
            if (!different) setAmounts(Object.fromEntries(units.map((u) => [u.id, amount || u.amount])));
            setDifferent(!different);
          }}
          className={wizardLink}
        >
          {different ? "Every unit pays the same" : "Units pay different amounts"}
        </button>
      ) : null}

      {changing ? (
        <div className="space-y-4 rounded-lg border border-line p-4">
          <div>
            <label htmlFor="how-often" className={wizardLabel}>How often</label>
            <select
              id="how-often"
              value={frequency}
              onChange={(e) => {
                setFrequency(e.target.value as PlanFrequency);
                setOneSchedule(true);
              }}
              className={wizardInput}
            >
              <option value="monthly">Every month</option>
              <option value="quarterly">Every quarter</option>
              <option value="annual">Once a year</option>
            </select>
          </div>
          {someNew ? (
            <div>
              <label htmlFor="starting" className={wizardLabel}>Starting</label>
              <select id="starting" value={month || thisMonth} onChange={(e) => setMonth(e.target.value)} className={wizardInput}>
                {months.map((m) => (
                  <option key={m} value={m}>{monthLabel(m)}</option>
                ))}
              </select>
              <p className="mt-1.5 text-[13px] text-mute">Pick an earlier month to track dues owners have paid since then.</p>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="flex flex-wrap items-center gap-x-3 text-[14px] text-ink">
          <span>
            {mixed ? "Units are charged on different schedules" : <>Charged <strong className="font-semibold">{EVERY[frequency].every}</strong></>}
            {someNew ? <>, starting <strong className="font-semibold">{monthLabel(month || thisMonth)}</strong></> : null}
          </span>
          <button type="button" onClick={() => setChanging(true)} className={wizardLink}>Change</button>
        </p>
      )}
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>{pending ? "Saving…" : "Continue"}</button>
    </form>
  );
}

function Dollars({ id, name, value, onChange, invalid, className }: { id: string; name: string; value: string; onChange: (v: string) => void; invalid?: true; className: string }) {
  return (
    <div className={`relative ${className}`}>
      <span aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 mt-[3px] -translate-y-1/2 text-[16px] text-mute">$</span>
      <input id={id} name={name} value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" autoComplete="off" placeholder="0" aria-invalid={invalid} className={`${wizardInput} pl-8 tabular-nums`} />
    </div>
  );
}
