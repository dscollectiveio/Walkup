"use client";

import { useActionState } from "react";
import { wizardButton, wizardError, wizardInput, wizardLabel } from "@/components/setup/wizard";
import { keepForm } from "@/lib/keep-form";
import { saveIncorporationDate, saveTaxIdentity } from "./actions";

export function IdentityForm({ legalName, ein }: { legalName: string; ein: string }) {
  const [state, action, pending] = useActionState(saveTaxIdentity, null);
  return (
    <form onSubmit={keepForm(action)} className="space-y-5">
      <div>
        <label htmlFor="legal_name" className={wizardLabel}>Legal name</label>
        <input id="legal_name" name="legal_name" defaultValue={legalName} maxLength={200} autoComplete="off" aria-describedby="legal_name_help" className={wizardInput} />
        <p id="legal_name_help" className="mt-1.5 text-[13px] text-mute">The full name on your declaration or last year&rsquo;s tax return.</p>
      </div>
      <div>
        <label htmlFor="ein" className={wizardLabel}>EIN</label>
        <input
          id="ein"
          name="ein"
          defaultValue={ein}
          inputMode="numeric"
          autoComplete="off"
          placeholder="12-3456789"
          aria-describedby="ein_help"
          aria-invalid={state?.field === "ein" || undefined}
          className={`${wizardInput} tabular`}
        />
        <p id="ein_help" className="mt-1.5 text-[13px] text-mute">The association&rsquo;s tax ID, 9 digits. It is on your IRS letter. Owners can&rsquo;t see it.</p>
      </div>
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>{pending ? "Saving…" : "Continue"}</button>
    </form>
  );
}

export function DateForm({ value, max }: { value: string; max: string }) {
  const [state, action, pending] = useActionState(saveIncorporationDate, null);
  return (
    <form onSubmit={keepForm(action)} className="space-y-5">
      <div>
        <label htmlFor="incorporated_on" className={wizardLabel}>Incorporated on</label>
        <input id="incorporated_on" name="incorporated_on" type="date" defaultValue={value} max={max} required className={wizardInput} />
      </div>
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>{pending ? "Saving…" : "Finish"}</button>
    </form>
  );
}
