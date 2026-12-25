"use client";

import { authButton, authError, authInput, authLabel } from "@/components/auth/auth-shell";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { RecoveryCodesPanel } from "@/components/auth/recovery-codes-panel";
import { verifyEnrollment } from "./actions";

export function MfaSetupForm({
  factorId,
  qrCode,
  secret,
  uri,
  next,
  completed = false,
}: {
  factorId: string;
  qrCode: string;
  secret: string;
  /** The otpauth:// link: tapping it on a phone opens the authenticator app with everything filled in. */
  uri: string;
  /** Where the person was going, a path on this site. */
  next: string;
  /**
   * Verifying sets auth cookies, which makes Next render this page again, and
   * by then the factor is verified. The page keeps this same component in
   * place (instead of redirecting) so the recovery codes it is showing are not
   * thrown away; with no action result to show, it just offers to continue.
   */
  completed?: boolean;
}) {
  const [state, action, pending] = useActionState(verifyEnrollment, null);

  const router = useRouter();
  const goHome = () => {
    router.push(next);
    router.refresh();
  };

  if (state && "done" in state) {
    return state.codes ? (
      <div className="space-y-4">
        <p className="text-[14px] text-ink">Two-step sign-in is on. Save your recovery codes before you continue.</p>
        <RecoveryCodesPanel codes={state.codes} doneLabel="Continue to Walkup" onDone={goHome} />
      </div>
    ) : (
      <div className="space-y-4">
        <p className="text-[14px] text-ink">Two-step sign-in is on.</p>
        <p className={authError}>
          {state.codesError ?? "We couldn't make your recovery codes."} You can make them any time under Account, Sign-in
          and security.
        </p>
        <button type="button" onClick={goHome} className={authButton}>
          Continue to Walkup
        </button>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="space-y-4">
        <p className="text-[14px] text-ink">Two-step sign-in is on.</p>
        <button type="button" onClick={goHome} className={authButton}>
          Continue to Walkup
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ol className="space-y-5">
        <Step n={1} picture={<AppPicture />} title="Open an authenticator app on your phone">
          iPhones have one built in, called Passwords. Google Authenticator is free on any phone.
        </Step>
        <Step n={2} picture={<ScanPicture />} title="Add Walkup to it">
          On a computer, tap the plus sign in the app and point your phone at this square.
        </Step>
      </ol>
      <div className="flex justify-center max-sm:hidden">
        <div className="rounded-2xl border border-line bg-white p-4 shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element -- qrCode is a data: URI, not a route-able asset */}
          <img src={qrCode} alt="Square code to scan with your authenticator app" className="h-48 w-48" />
        </div>
      </div>
      <div className="space-y-1 text-center">
        {uri.startsWith("otpauth://") ? (
          <a href={uri} className={`${authButton} sm:hidden`}>
            Open my authenticator app
          </a>
        ) : null}
        <details className="text-[13px] text-mute">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-semibold text-ink underline underline-offset-4">Type the key instead</summary>
          <p>
            In the app, choose to enter a key, name it Walkup, and type: <span className="figures break-all font-semibold text-ink">{secret}</span>
          </p>
        </details>
      </div>
      <ol start={3}>
        <Step n={3} picture={<CodePicture />} title="Type the 6 numbers it shows">
          They change every 30 seconds. Any current one works.
        </Step>
      </ol>

      <form action={action} className="space-y-4">
        <input type="hidden" name="factorId" value={factorId} />
        <div>
          <label htmlFor="code" className={authLabel}>
            6-digit code
          </label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            className={`${authInput} text-center text-[20px] tracking-[0.4em]`}
            placeholder="123456"
            maxLength={6}
            autoFocus
          />
        </div>

        {state && "error" in state ? (
          <p className={authError}>
            {state.error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending}
          className={authButton}
        >
          {pending ? "Checking…" : "Turn on and continue"}
        </button>
      </form>
    </div>
  );
}

function Step({ n, picture, title, children }: { n: number; picture: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-4">
      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-fill text-ink">{picture}</span>
      <div>
        <p className="text-[15px] font-semibold text-ink">
          {n}. {title}
        </p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-mute">{children}</p>
      </div>
    </li>
  );
}

const art = { viewBox: "0 0 48 48", className: "h-12 w-12", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const phone = <rect x="14" y="5" width="20" height="38" rx="4" />;

function AppPicture() {
  return (
    <svg {...art}>
      {phone}
      <rect x="19" y="16" width="10" height="10" rx="2.5" className="fill-brass stroke-brass" />
      <path d="M22 21.2l1.6 1.6 2.6-3" />
      <path d="M22 38h4" />
    </svg>
  );
}

function ScanPicture() {
  return (
    <svg {...art}>
      <rect x="4" y="12" width="22" height="22" rx="2" />
      <path d="M9 17h4v4H9zM17 17h4v4h-4zM9 25h4v4H9z" className="fill-brass stroke-brass" />
      <rect x="31" y="9" width="13" height="28" rx="3" />
      <path d="M36.5 33h2" />
    </svg>
  );
}

function CodePicture() {
  return (
    <svg {...art}>
      {phone}
      <path d="M18.5 19v5M22 19v5M25.5 19v5M29 19v5" className="stroke-brass" />
      <path d="M22 38h4" />
    </svg>
  );
}
