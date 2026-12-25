"use client";

import { useActionState, useState } from "react";
import { ImportUploader } from "@/app/insurance/components/insurance-uploader";
import { wizardButton, wizardError, wizardInput, wizardLabel } from "@/components/setup/wizard";
import { keepForm } from "@/lib/keep-form";
import { saveQuickPolicy } from "./actions";

export function QuickPolicyForm({ aiOn, min }: { aiOn: boolean; min: string }) {
  const [token] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useActionState(saveQuickPolicy, null);
  return (
    <div className="space-y-6">
      {aiOn ? (
        <>
          <div>
            <p className={wizardLabel}>Have the declarations page?</p>
            <p className="mb-3 mt-1 text-[13px] text-mute">It is the first page or two of the policy. Walkup reads it and you check what it found.</p>
            <ImportUploader aiOn />
          </div>
          <p className="flex items-center gap-3 text-[13px] text-mute before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or type two things</p>
        </>
      ) : null}
      <form onSubmit={keepForm(action)} className="space-y-5">
        <input type="hidden" name="token" value={token} />
        <div>
          <label htmlFor="carrier" className={wizardLabel}>Insurance company</label>
          <input id="carrier" name="carrier" required maxLength={200} autoComplete="off" aria-invalid={state?.field === "carrier" || undefined} className={wizardInput} />
        </div>
        <div>
          <label htmlFor="renews_on" className={wizardLabel}>Renewal date</label>
          <input id="renews_on" name="renews_on" type="date" required min={min} aria-invalid={state?.field === "renews_on" || undefined} className={wizardInput} />
        </div>
        {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
        <button type="submit" disabled={pending} className={wizardButton}>{pending ? "Saving…" : "Finish"}</button>
      </form>
    </div>
  );
}
