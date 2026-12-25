"use client";

import { useActionState, useState } from "react";
import { wizardButton, wizardError, wizardInput, wizardLabel } from "@/components/setup/wizard";
import { keepForm } from "@/lib/keep-form";
import { saveWaysToPay } from "./actions";

export interface SavedWays {
  zelle: string;
  mailing: string;
  routing: string;
  account: string;
}

/** Screen 3: tick a way to pay, then only its boxes. */
export function PayForm({ saved, payee, address }: { saved: SavedWays; payee: string; address: string }) {
  const [state, action, pending] = useActionState(saveWaysToPay, null);
  const [on, setOn] = useState({ zelle: Boolean(saved.zelle), check: Boolean(saved.mailing), bank: Boolean(saved.routing || saved.account) });
  const way = (key: keyof typeof on) => ({ name: `way:${key}`, checked: on[key], onChange: (v: boolean) => setOn({ ...on, [key]: v }) });
  const invalid = (field: string) => (state?.field === field ? true : undefined);
  return (
    <form onSubmit={keepForm(action)} className="space-y-3">
      <Way {...way("zelle")} label="Zelle">
        <label htmlFor="zelle" className={wizardLabel}>Email or mobile number your Zelle uses</label>
        <input id="zelle" name="zelle" defaultValue={saved.zelle} autoComplete="off" aria-invalid={invalid("zelle")} className={wizardInput} />
      </Way>
      <Way {...way("check")} label="Check">
        <label htmlFor="mailing" className={wizardLabel}>Mail checks to</label>
        <textarea id="mailing" name="mailing" rows={3} defaultValue={saved.mailing || address} aria-invalid={invalid("mailing")} className={wizardInput} />
      </Way>
      <Way {...way("bank")} label="Bank transfer">
        <div className="space-y-4">
          <div>
            <label htmlFor="payee" className={wizardLabel}>Name on the account</label>
            <input id="payee" name="payee" defaultValue={payee} autoComplete="off" aria-invalid={invalid("payee")} className={wizardInput} />
          </div>
          <div>
            <label htmlFor="routing" className={wizardLabel}>Routing number <span className="font-normal text-mute">(9 digits)</span></label>
            <input id="routing" name="routing" defaultValue={saved.routing} inputMode="numeric" autoComplete="off" aria-invalid={invalid("routing")} className={`${wizardInput} tabular-nums`} />
          </div>
          <div>
            <label htmlFor="account" className={wizardLabel}>Account number</label>
            <input id="account" name="account" defaultValue={saved.account} inputMode="numeric" autoComplete="off" aria-invalid={invalid("account")} className={`${wizardInput} tabular-nums`} />
          </div>
          <p className="text-[13px] text-mute">Both are at the bottom of a check. Only signed-in people in your building can see them.</p>
        </div>
      </Way>
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <div className="pt-2">
        <button type="submit" disabled={pending} className={wizardButton}>{pending ? "Saving…" : "Finish"}</button>
      </div>
    </form>
  );
}

function Way({ name, label, checked, onChange, children }: { name: string; label: string; checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line-strong px-4 has-[:checked]:border-ink">
      <label className="flex min-h-[52px] cursor-pointer items-center gap-3 text-[15px] font-semibold text-ink">
        <input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-ink" />
        {label}
      </label>
      {checked ? <div className="border-t border-line py-4">{children}</div> : null}
    </div>
  );
}
