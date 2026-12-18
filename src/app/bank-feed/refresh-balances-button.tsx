"use client";

import { useState, useTransition } from "react";
import { refreshBankBalances } from "./actions";
import { LINK_ACTION } from "./bank-card-actions";

/** Board admin only: ask the bank for today's balances now. Limited to once every five minutes per bank. */
export function RefreshBalancesButton({ connectionId }: { connectionId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  return (
    <>
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <span aria-hidden="true" className="hidden text-mute-soft sm:inline">
          ·
        </span>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              setNote(null);
              const result = await refreshBankBalances(connectionId);
              if (result.error) setError(result.error);
              else setNote(result.cached ? "Updated. Your bank only shares its last update, not live balances." : "Balances updated.");
            })
          }
          className={LINK_ACTION}
        >
          {pending ? "Refreshing…" : "Refresh balances"}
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
