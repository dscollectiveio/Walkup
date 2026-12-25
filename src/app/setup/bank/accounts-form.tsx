"use client";

import { useActionState } from "react";
import { wizardButton, wizardError } from "@/components/setup/wizard";
import { money } from "@/components/ui";
import { keepForm } from "@/lib/keep-form";
import { saveAccountKinds } from "./actions";

export interface AccountChoice {
  id: string;
  name: string;
  mask: string | null;
  balance: number | null;
  kind: "everyday" | "savings";
}

const KINDS = [
  { value: "everyday", label: "Everyday" },
  { value: "savings", label: "Savings" },
] as const;

/** Screen 2: already answered from what the bank calls each account; the board only corrects it. */
export function AccountsForm({ accounts }: { accounts: AccountChoice[] }) {
  const [state, action, pending] = useActionState(saveAccountKinds, null);
  return (
    <form onSubmit={keepForm(action)} className="space-y-4">
      {accounts.map((a) => (
        <fieldset key={a.id} className="rounded-lg border border-line p-4">
          <legend className="sr-only">{a.name}</legend>
          <div className="flex items-baseline justify-between gap-4">
            <p className="min-w-0 text-[15px] font-semibold text-ink">
              {a.name}
              {a.mask ? <span className="font-normal text-mute"> ••{a.mask}</span> : null}
            </p>
            {a.balance === null ? null : <p className="shrink-0 text-[15px] tabular-nums text-ink">{money(a.balance)}</p>}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {KINDS.map((k) => (
              <label
                key={k.value}
                className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-line-strong text-[14px] font-semibold text-ink has-[:checked]:border-ink has-[:checked]:bg-fill has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brass"
              >
                <input type="radio" name={`kind:${a.id}`} value={k.value} defaultChecked={a.kind === k.value} className="accent-ink" />
                {k.label}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>{pending ? "Saving…" : "Continue"}</button>
    </form>
  );
}
