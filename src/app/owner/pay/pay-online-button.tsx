"use client";

import { useActionState, useState } from "react";
import { btnPrimary, inputClass, labelClass } from "@/components/repairs/styles";
import { payDuesOnline, type PayOnlineState } from "./online-actions";

/** "Pay $400 by bank transfer": opens Stripe's page for the unit's full balance, or the part the owner types. */
export function PayOnlineButton({ unitId, balance, label }: { unitId: string; balance: string; label: string }) {
  const [part, setPart] = useState<string | null>(null);
  const [state, action, pending] = useActionState<PayOnlineState | null>(async () => payDuesOnline(unitId, part), null);
  const id = `pay-part-${unitId}`;
  return (
    <form action={action}>
      {part !== null ? (
        <div className="mb-3 max-w-[14rem]">
          <label htmlFor={id} className={labelClass}>
            Amount to pay
          </label>
          <input
            id={id}
            value={part}
            onChange={(e) => setPart(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            aria-invalid={state?.error ? true : undefined}
            aria-describedby={state?.error ? `${id}-error` : undefined}
            className={inputClass}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="submit" disabled={pending} className={`${btnPrimary} w-full sm:w-auto`}>
          {pending ? "Opening Stripe…" : part === null ? label : "Pay by bank transfer"}
        </button>
        <button
          type="button"
          onClick={() => setPart(part === null ? balance : null)}
          className="inline-flex min-h-[44px] items-center text-[13px] font-medium text-ink underline underline-offset-2"
        >
          {part === null ? "Pay a different amount" : "Pay the full balance"}
        </button>
      </div>
      {state?.error ? (
        <p id={`${id}-error`} role="alert" className="mt-2 text-[12px] text-bad-text">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
