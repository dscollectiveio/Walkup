"use client";

import { useState, useTransition } from "react";
import { todayIso } from "@/lib/dates";
import { moveOutPerson } from "./actions";

export function MoveOutButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-[12px] text-mute underline-offset-2 hover:underline max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center"
    >
      Move out
    </button>
  );
}

/** Ends someone's ownership, board position and access in one step, after they confirm the last day. */
export function MoveOutForm({ personId, fullName, onClose }: { personId: string; fullName: string; onClose: () => void }) {
  const [lastDay, setLastDay] = useState(() => todayIso());
  const [moving, startMove] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="w-full space-y-3 rounded-lg border border-line bg-fill p-4">
      <p className="text-[13px] text-ink">
        This ends {fullName}&rsquo;s ownership, board position and sign-in access. Their payments and history stay.
      </p>
      <div>
        <label htmlFor={`last-${personId}`} className="block text-[12px] font-medium text-ink">Last day as an owner</label>
        <input
          id={`last-${personId}`}
          type="date"
          max={todayIso()}
          value={lastDay}
          onChange={(e) => setLastDay(e.target.value)}
          className="mt-1 min-h-[44px] rounded-lg border border-line-strong bg-paper px-3 text-[16px] text-ink sm:text-[13px]"
        />
      </div>
      {error ? <p role="alert" className="text-[12px] text-bad-text">{error}</p> : null}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={moving || !lastDay}
          onClick={() =>
            startMove(async () => {
              setError(null);
              const r = await moveOutPerson(personId, lastDay);
              if (r.error) setError(r.error);
              else onClose();
            })
          }
          className="rounded-md bg-ink px-3 py-1.5 max-sm:min-h-[44px] text-[12px] font-medium text-paper hover:bg-ink-mid disabled:opacity-50"
        >
          {moving ? "Saving…" : "Move them out"}
        </button>
        <button type="button" onClick={onClose} className="rounded-md border border-line-strong bg-paper px-3 py-1.5 max-sm:min-h-[44px] text-[12px] text-ink hover:bg-fill">
          Cancel
        </button>
      </div>
    </div>
  );
}
