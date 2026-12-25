"use client";

import { useActionState } from "react";
import { wizardButton, wizardError, wizardInput, wizardLabel } from "@/components/setup/wizard";
import { ordinal } from "@/lib/dues/installments";
import { keepForm } from "@/lib/keep-form";
import { saveDueDay } from "./actions";

export function DayForm({ day }: { day: number }) {
  const [state, action, pending] = useActionState(saveDueDay, null);
  return (
    <form onSubmit={keepForm(action)} className="space-y-5">
      <div>
        <label htmlFor="due_day" className={wizardLabel}>Due on the</label>
        <select id="due_day" name="due_day" defaultValue={day} className={wizardInput}>
          {Array.from({ length: 28 }, (_, i) => (
            <option key={i + 1} value={i + 1}>{ordinal(i + 1)}</option>
          ))}
        </select>
      </div>
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>{pending ? "Saving…" : "Continue"}</button>
    </form>
  );
}
