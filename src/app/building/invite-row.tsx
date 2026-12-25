"use client";

import { useState, useTransition } from "react";
import { deleteInvite, renewInvite } from "./actions";
import { ROLE_LABEL as ROLE_NAMES } from "@/lib/access/outside-roles";

export interface InviteRecord {
  id: string;
  token: string;
  role: string;
  email: string | null;
  expiresAt: string;
  redeemedAt: string | null;
}

const ROLE_LABEL: Record<string, string> = ROLE_NAMES;

function status(invite: InviteRecord): { label: string; className: string } {
  if (invite.redeemedAt) return { label: "Joined", className: "text-good-text" };
  if (new Date(invite.expiresAt) < new Date()) {
    return { label: "Expired", className: "text-mute-soft" };
  }
  return { label: "Pending", className: "text-mute" };
}

export function InviteRow({ invite, canRevokeInvites = false }: { invite: InviteRecord; canRevokeInvites?: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startDelete] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [renewed, setRenewed] = useState<string | null>(null);
  const [renewing, startRenew] = useTransition();
  const { label, className } = status(invite);
  // Only a board admin can revoke a pending invite (0075).
  const canRevoke = !invite.redeemedAt && canRevokeInvites;
  const link =
    typeof window !== "undefined" ? `${window.location.origin}/invite/${invite.token}` : "";

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <span className="text-[13px] font-medium text-ink">
          {ROLE_LABEL[invite.role] ?? invite.role}
        </span>
        {invite.email ? <span className="ml-2 break-all text-[12px] text-mute">{invite.email}</span> : null}
        <span className={`ml-2 text-[12px] sm:text-[11px] ${className}`}>{label}</span>
        <div className="mt-0.5 text-[12px] sm:text-[11px] text-mute-soft">
          {invite.redeemedAt
            ? `Joined ${new Date(invite.redeemedAt).toLocaleDateString()}`
            : `Expires ${new Date(invite.expiresAt).toLocaleDateString()}`}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {!invite.redeemedAt && new Date(invite.expiresAt) >= new Date() ? (
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(link);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="rounded-md border border-line-strong px-2.5 py-1 max-sm:min-h-[44px] text-[12px] sm:text-[11px] text-ink hover:bg-fill"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        ) : null}
        {canRevoke && !confirming ? (
          <button
            type="button"
            disabled={renewing}
            onClick={() =>
              startRenew(async () => {
                setError(null);
                const r = await renewInvite(invite.id);
                if ("error" in r) setError(r.error);
                else setRenewed(`${window.location.origin}/invite/${r.token}`);
              })
            }
            className="rounded-md border border-line-strong px-2.5 py-1 max-sm:min-h-[44px] text-[12px] sm:text-[11px] text-ink hover:bg-fill disabled:opacity-50"
          >
            {renewing ? "Making…" : "New link"}
          </button>
        ) : null}
        {canRevoke ? (
          confirming ? (
            <span className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  startDelete(async () => {
                    setError(null);
                    const result = await deleteInvite(invite.id);
                    if (result.error) setError(result.error);
                    else setConfirming(false);
                  })
                }
                className="rounded-md border border-bad-line bg-bad-tint px-2.5 py-1 max-sm:min-h-[44px] text-[12px] sm:text-[11px] font-medium text-bad-text hover:bg-bad-tint/80"
              >
                {pending ? "Revoking…" : "Confirm revoke"}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="text-[12px] text-mute underline-offset-2 hover:underline max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center"
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="text-[12px] text-bad-text underline-offset-2 hover:underline max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center"
            >
              Revoke
            </button>
          )
        ) : null}
      </div>
      {renewed ? <p role="status" className="w-full break-all text-[12px] text-good-text">New link: {renewed}</p> : null}
      {error ? <p className="w-full text-[12px] sm:text-[11px] text-bad-text">{error}</p> : null}
    </li>
  );
}
