"use client";

import { useState, useTransition } from "react";
import { DraftEmail } from "@/components/email/draft-email";
import { inviteEmailBody, inviteEmailSubject } from "@/lib/owner/invite-email";
import { OWNER_INVITE_DAYS } from "@/lib/access/outside-roles";
import { createOwnerInvite } from "./owner-invite-actions";

/**
 * "Invite to sign in" for a person with no login (owner-portal-spec 5.3).
 * Mount it in the person row. After the invite is made it offers the link and a
 * draft email the board sends from their own mail app.
 */
export function InviteToSignIn({
  personId,
  associationName,
  boardContactName,
}: {
  personId: string;
  associationName: string;
  boardContactName: string | null;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ url: string; email: string | null; fullName: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [needsEmail, setNeedsEmail] = useState(false);
  const [email, setEmail] = useState("");

  function create() {
    setError(null);
    start(async () => {
      const r = await createOwnerInvite(personId, email || undefined);
      if ("needsEmail" in r) setNeedsEmail(true);
      else if ("error" in r) setError(r.error);
      else setMade({ url: `${window.location.origin}/invite/${r.token}`, email: r.email, fullName: r.fullName });
    });
  }

  if (!made) {
    return (
      <div>
        {needsEmail ? (
          <div className="mb-2 max-w-xs">
            <label htmlFor={`invite-email-${personId}`} className="block text-[12px] font-medium text-ink">Email they will sign in with</label>
            <input
              id={`invite-email-${personId}`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-paper px-3 text-[16px] text-ink sm:text-[13px]"
            />
          </div>
        ) : null}
        <button
          type="button"
          onClick={create}
          disabled={pending || (needsEmail && !email)}
          className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-line-strong bg-paper px-4 py-2 text-[13px] font-medium text-ink hover:bg-fill disabled:opacity-60"
        >
          {pending ? "Making the invite..." : "Invite to sign in"}
        </button>
        {error ? (
          <p role="alert" className="mt-1 text-[13px] text-bad-text">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p role="status" className="text-[13px] text-good-text">
        Invite made. It works once and expires in {OWNER_INVITE_DAYS} days.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 break-all rounded bg-fill px-2 py-1 text-[12px] text-ink">{made.url}</code>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(made.url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              setCopied(false);
            }
          }}
          className="inline-flex min-h-[44px] items-center rounded-md border border-line-strong bg-paper px-3 text-[13px] font-medium text-ink hover:bg-fill"
        >
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <DraftEmail
        to={made.email ? [made.email] : []}
        subject={inviteEmailSubject(associationName)}
        body={inviteEmailBody({ fullName: made.fullName, associationName, inviteUrl: made.url, boardContactName })}
        title="Email to send with the link"
      />
    </div>
  );
}
