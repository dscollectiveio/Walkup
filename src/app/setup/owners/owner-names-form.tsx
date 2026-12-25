"use client";

import { useActionState, useState } from "react";
import { wizardButton, wizardError, wizardInput } from "@/components/setup/wizard";
import { saveOwnerNames } from "./actions";

/** One name box per unit without an owner. "That's me" fills in the name of the person signed in. */
export function OwnerNamesForm({ units, me }: { units: { id: string; label: string }[]; me: string | null }) {
  const [state, action, pending] = useActionState(saveOwnerNames, null);
  const [names, setNames] = useState<Record<string, string>>({});
  const set = (id: string, name: string) => setNames((n) => ({ ...n, [id]: name }));

  return (
    <form action={action} className="space-y-5">
      <ul className="max-h-[26rem] space-y-4 overflow-y-auto p-1">
        {units.map((u) => (
          <li key={u.id}>
            <div className="flex min-h-[32px] items-end justify-between gap-3 max-sm:min-h-[44px]">
              <label htmlFor={`owner-${u.id}`} className="text-[13px] font-semibold text-ink">{u.label}</label>
              {me && !names[u.id] ? (
                <button
                  type="button"
                  onClick={() => set(u.id, me)}
                  aria-label={`That's me: ${u.label}`}
                  className="inline-flex min-h-[32px] items-center text-[13px] text-ink underline underline-offset-4 hover:no-underline max-sm:min-h-[44px]"
                >
                  That&rsquo;s me
                </button>
              ) : null}
            </div>
            <input type="hidden" name="unit_id" value={u.id} />
            <input
              id={`owner-${u.id}`}
              name="name"
              value={names[u.id] ?? ""}
              onChange={(e) => set(u.id, e.target.value)}
              maxLength={120}
              autoComplete="off"
              placeholder="Full name"
              className={`${wizardInput} !mt-0.5`}
            />
          </li>
        ))}
      </ul>
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>
        {pending ? "Saving…" : "Save names"}
      </button>
    </form>
  );
}
