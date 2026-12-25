"use client";

import { useActionState, useState } from "react";
import { ConnectBankButton } from "@/app/bank-feed/connect-bank-button";
import { wizardButton, wizardError, wizardInput, wizardLabel } from "@/components/setup/wizard";
import { keepForm } from "@/lib/keep-form";
import { longDate } from "@/lib/dates";
import { booksYearLabel, MONTHS } from "@/lib/setup/bank";
import { saveBooksStart, saveBooksYear } from "./actions";

const smallButton = "inline-flex min-h-[44px] items-center text-[14px] font-semibold text-ink underline underline-offset-4 hover:no-underline";
const saveButton = "min-h-[44px] rounded-lg bg-ink px-4 text-[14px] font-semibold text-paper hover:bg-ink-mid disabled:opacity-60";

/** Screen 1: two facts already filled in, and one button. */
export function ConnectScreen({
  endMonth,
  startOn,
  earliest,
  today,
  yearLocked,
}: {
  endMonth: number;
  startOn: string;
  earliest: string;
  today: string;
  /** Entries are already in the books, so the year can't move. */
  yearLocked: boolean;
}) {
  const [editing, setEditing] = useState<"year" | "start" | null>(null);
  const close = () => setEditing(null);

  return (
    <div className="space-y-6">
      <div className="divide-y divide-line rounded-lg border border-line px-4">
        {editing === "year" ? (
          <Editor action={saveBooksYear} onDone={close}>
            <label htmlFor="end_month" className={wizardLabel}>Last month of your books year</label>
            <select id="end_month" name="end_month" defaultValue={endMonth} className={wizardInput}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
            <p className="mt-1.5 text-[13px] text-mute">Most small buildings use December. If last year&rsquo;s tax return says otherwise, use that.</p>
          </Editor>
        ) : (
          <Fact onChange={yearLocked ? undefined : () => setEditing("year")} changeLabel="Change the books year">
            Your books run <strong className="font-semibold">{booksYearLabel(endMonth)}</strong>
          </Fact>
        )}
        {editing === "start" ? (
          <Editor action={saveBooksStart} onDone={close}>
            <label htmlFor="start_on" className={wizardLabel}>Bring in bank activity from</label>
            <input id="start_on" name="start_on" type="date" defaultValue={startOn} min={earliest} max={today} className={wizardInput} />
            <p className="mt-1.5 text-[13px] text-mute">Up to two years back. Choose it now: older activity can&rsquo;t be added from the bank later.</p>
          </Editor>
        ) : (
          <Fact onChange={() => setEditing("start")} changeLabel="Change the start date">
            Bring in activity from <strong className="font-semibold">{longDate(startOn)}</strong>
          </Fact>
        )}
      </div>
      <ConnectBankButton booksStart={startOn} fromSetup disabled={editing !== null} className={wizardButton} />
    </div>
  );
}

function Fact({ children, onChange, changeLabel }: { children: React.ReactNode; onChange?: () => void; changeLabel: string }) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-4 py-1">
      <p className="text-[15px] text-ink">{children}</p>
      {onChange ? (
        <button type="button" onClick={onChange} aria-label={changeLabel} className={smallButton}>Change</button>
      ) : null}
    </div>
  );
}

function Editor({
  action,
  onDone,
  children,
}: {
  action: (prev: { ok?: true; error?: string } | null, data: FormData) => Promise<{ ok?: true; error?: string } | null>;
  onDone: () => void;
  children: React.ReactNode;
}) {
  const [state, run, pending] = useActionState(async (prev: { ok?: true; error?: string } | null, data: FormData) => {
    const result = await action(prev, data);
    if (result?.ok) onDone();
    return result;
  }, null);
  return (
    <form onSubmit={keepForm(run)} className="py-4">
      {children}
      {state?.error ? <p role="alert" className={`mt-3 ${wizardError}`}>{state.error}</p> : null}
      <div className="mt-3 flex items-center gap-4">
        <button type="submit" disabled={pending} className={saveButton}>{pending ? "Saving…" : "Save"}</button>
        <button type="button" onClick={onDone} className={smallButton}>Cancel</button>
      </div>
    </form>
  );
}
