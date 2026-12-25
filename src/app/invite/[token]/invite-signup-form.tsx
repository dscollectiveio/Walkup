"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signUp } from "@/app/login/actions";
import { ResendLink } from "@/components/auth/resend-link";
import { PasswordInput } from "@/components/auth/password-input";
import { MIN_PASSWORD } from "@/lib/security/password";
import { btnPrimary } from "@/components/repairs/styles";

export function InviteSignupForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(signUp, null);

  if (state?.checkEmail) {
    return (
      <div className="mt-8 rounded-lg border border-good-line bg-good-tint px-4 py-3 text-[14px] text-good-text">
        <p className="font-semibold">Check your email</p>
        <p className="mt-1">
          We sent a link to <strong>{state.email}</strong> to check the address is yours. Tap it and you&rsquo;ll come back here to finish joining.
        </p>
        <p className="mt-2 text-[13px]">
          Nothing after a few minutes? Check spam, or <ResendLink email={state.email} />
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="invite_token" value={token} />

      <div>
        <label htmlFor="email" className="block text-[12px] font-medium text-ink">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-describedby="email-hint"
          className="mt-1 w-full rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] sm:text-[13px] text-ink"
        />
        <p id="email-hint" className="mt-1.5 text-[12px] text-mute">Use the email address the board sent this link to. It only works for that one.</p>
      </div>

      <div>
        <label htmlFor="password" className="block text-[12px] font-medium text-ink">
          Password
        </label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD}
          className="mt-1 w-full rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] sm:text-[13px] text-ink"
        />
        <p className="mt-1.5 text-[12px] text-mute">At least {MIN_PASSWORD} characters. A few random words works well.</p>
      </div>

      <div className="flex items-start gap-2">
        <input
          id="privacy_consent"
          name="privacy_consent"
          type="checkbox"
          required
          className="mt-0.5 rounded border-line-strong"
        />
        <label htmlFor="privacy_consent" className="text-[12px] text-mute">
          I agree to the{" "}
          <Link href="/terms" target="_blank" className="text-ink underline-offset-2 hover:underline">
            Terms of Service
          </Link>{" "}
          and the{" "}
          <Link href="/privacy" target="_blank" className="text-ink underline-offset-2 hover:underline">
            Privacy Policy
          </Link>
          .
        </label>
      </div>

      {state?.error ? (
        <p className="border-l-[3px] border-bad bg-bad-tint px-3 py-2 text-[13px] text-bad-text">
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className={`${btnPrimary} w-full`}
      >
        {pending ? "Creating account…" : "Create account and join"}
      </button>
    </form>
  );
}
