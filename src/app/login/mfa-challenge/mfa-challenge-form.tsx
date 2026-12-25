"use client";

import { authButton, authError, authInput, authLabel } from "@/components/auth/auth-shell";
import { useActionState, useState } from "react";
import { redeemRecoveryCode, verifyChallenge } from "./actions";

export function MfaChallengeForm({ factorId, next }: { factorId: string; next?: string }) {
  const [state, action, pending] = useActionState(verifyChallenge, null);
  const [recState, recAction, recPending] = useActionState(redeemRecoveryCode, null);
  const [recovering, setRecovering] = useState(false);

  if (recovering) {
    return (
      <form action={recAction} className="space-y-5">
        <ol className="list-decimal space-y-1 pl-5 text-[14px] leading-relaxed text-ink">
          <li>Type one of the backup codes you saved.</li>
          <li>Set up your authenticator app again on your phone.</li>
          <li>Save the new codes. The old ones stop working.</li>
        </ol>
        <p className="text-[13px] text-mute">Five wrong tries pause this screen for 15 minutes.</p>
        <div>
          <label htmlFor="recoveryCode" className={authLabel}>
            Recovery code
          </label>
          <input
            id="recoveryCode"
            name="recoveryCode"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            autoFocus
            required
            className={`${authInput} text-center text-[18px] uppercase tracking-[0.2em]`}
            placeholder="ABCDE-12345"
            maxLength={16}
          />
        </div>

        {recState?.error ? <p className={authError}>{recState.error}</p> : null}

        <button type="submit" disabled={recPending} className={authButton}>
          {recPending ? "Checking…" : "Use recovery code"}
        </button>
        <button
          type="button"
          onClick={() => setRecovering(false)}
          className="inline-flex min-h-[44px] w-full items-center justify-center text-[14px] font-semibold text-ink underline underline-offset-2"
        >
          Back to the authenticator code
        </button>
      </form>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="factorId" value={factorId} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <div>
        <label htmlFor="code" className={authLabel}>
          6-digit code
        </label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          className={`${authInput} text-center text-[20px] tracking-[0.4em]`}
          placeholder="123456"
          maxLength={6}
        />
      </div>
      <label className="flex min-h-[44px] items-center gap-2.5 text-[14px] text-ink">
        <input type="checkbox" name="remember" className="h-4 w-4 rounded border-line-strong accent-ink" />
        Don&rsquo;t ask on this device for 30 days
      </label>
      <p className="!mt-0 text-[12px] text-mute">Only on a phone or computer that is yours.</p>

      {state?.error ? (
        <p className={authError}>
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className={authButton}
      >
        {pending ? "Verifying…" : "Verify"}
      </button>
      <button
        type="button"
        onClick={() => setRecovering(true)}
        className="inline-flex min-h-[44px] w-full items-center justify-center text-[14px] font-semibold text-ink underline underline-offset-2"
      >
        Lost your authenticator? Use a recovery code
      </button>
    </form>
  );
}
