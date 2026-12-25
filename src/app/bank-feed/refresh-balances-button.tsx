"use client";

import { useEffect, useState, useTransition } from "react";
import { refreshBankBalances } from "./actions";
import { LINK_ACTION } from "./bank-card-actions";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** Board admin only: ask the bank for today's balances now. Works once every five minutes per bank, and says when it works again. */
export function RefreshBalancesButton({ connectionId, availableAt }: { connectionId: string; availableAt: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // The wait that has run out; a newer one from the server starts a new wait.
  const [passed, setPassed] = useState<string | null>(null);
  const waiting = availableAt !== null && passed !== availableAt;

  useEffect(() => {
    if (!availableAt) return;
    const timer = setTimeout(() => setPassed(availableAt), Math.max(0, new Date(availableAt).getTime() - Date.now()));
    return () => clearTimeout(timer);
  }, [availableAt]);

  return (
    <>
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <span aria-hidden="true" className="hidden text-mute-soft sm:inline">
          ·
        </span>
        <button
          type="button"
          disabled={pending || waiting}
          onClick={() =>
            start(async () => {
              setError(null);
              setNote(null);
              const result = await refreshBankBalances(connectionId);
              if (result.error) setError(result.error);
              else setNote(result.cached ? "Updated. Your bank only shares its last update, not live balances." : "Balances updated.");
            })
          }
          className={`${LINK_ACTION} disabled:no-underline`}
        >
          {/* The time is in the reader's own zone, which only the browser knows. */}
          <span suppressHydrationWarning>
            {pending ? "Refreshing…" : waiting ? `Refresh again at ${clock(availableAt)}` : "Refresh balances"}
          </span>
        </button>
      </span>
      {note ? <p className="basis-full text-[12px] text-mute">{note}</p> : null}
      {error ? (
        <p className="basis-full text-[12px] text-bad-text" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
