"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markDuplicate } from "@/app/maintenance/actions";
import { Card } from "@/components/ui";
import { btnSecondary, errorClass, inputClass, labelClass } from "@/components/repairs/styles";

/** "Mark as a duplicate" (repairs-spec §5.9): pick the original from the open problems; this one closes and points at it. */
export function DuplicateForm({ ticketId, open }: { ticketId: string; open: { reference: number; title: string }[] }) {
  const router = useRouter();
  const id = useId();
  const [ref, setRef] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card navy title="Mark as a duplicate">
      {open.length === 0 ? (
        <p className="text-[13px] text-mute">There is no other open problem.</p>
      ) : (
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              setError(null);
              const r = await markDuplicate(ticketId, Number(ref));
              if ("error" in r) setError(r.error);
              else router.refresh();
            });
          }}
        >
          <div className="min-w-0 flex-1">
            <label htmlFor={id} className={labelClass}>
              Same problem as
            </label>
            <select id={id} value={ref} onChange={(e) => setRef(e.target.value)} className={inputClass}>
              <option value="">Pick an open problem</option>
              {open.map((o) => (
                <option key={o.reference} value={o.reference}>
                  #{o.reference} {o.title}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" disabled={pending || !ref} className={btnSecondary}>
            {pending ? "Saving…" : "Close as duplicate"}
          </button>
        </form>
      )}
      {error ? <p className={`mt-2 ${errorClass}`}>{error}</p> : null}
    </Card>
  );
}
