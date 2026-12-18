"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { syncBankTransactions } from "@/app/bank-feed/actions";

/** "Sync now" inside the Start here panel: syncs every connected bank, then reloads the page's numbers. Board admin only. */
export function SyncNowLink({ connectionIds }: { connectionIds: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            for (const id of connectionIds) {
              const r = await syncBankTransactions(id);
              if (r.error) {
                setError(r.needsReconnect ? "A bank needs you to sign in again. Open Bank Feed to reconnect." : r.error);
                break;
              }
            }
            router.refresh();
          })
        }
        className="inline-flex min-h-[44px] items-center font-bold text-paper underline underline-offset-2 hover:no-underline disabled:opacity-70"
      >
        {pending ? "Syncing…" : "Sync now"}
      </button>
      {error ? (
        <span role="alert" className="basis-full text-[13px] text-paper">
          {error}
        </span>
      ) : null}
    </>
  );
}
