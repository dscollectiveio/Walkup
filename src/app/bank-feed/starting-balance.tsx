"use client";

import { useState, useTransition } from "react";
import { money } from "@/components/ui";
import { btnLink, btnPrimary, errorClass, hintClass, inputClass, labelClass } from "@/components/repairs/styles";
import { longDate } from "@/lib/dates";
import { parseBalance, type StartingBalance } from "@/lib/books/starting-balance";
import { confirmStartingBalance } from "./starting-balance-actions";

const nameOf = (a: { name: string; mask: string | null }) => `${a.name}${a.mask ? ` ••${a.mask}` : ""}`;

/** "On January 1 your account held $X. Is that right?" One yes, or the right figure typed in. */
export function StartingBalanceQuestion({ item, canConfirm }: { item: StartingBalance; canConfirm: boolean }) {
  const known = item.accounts.every((a) => a.suggested !== null);
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(item.accounts.map((a) => [a.id, a.saved ?? a.suggested ?? ""])),
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const day = longDate(item.startsOn);
  const one = item.accounts.length === 1;

  const save = (amounts: Record<string, string>) => {
    if (Object.values(amounts).some((v) => parseBalance(v) === null)) {
      setError("Enter each amount as dollars and cents, like 1,250.00.");
      return;
    }
    start(async () => {
      setError(null);
      const result = await confirmStartingBalance({ cashAccountId: item.cashAccountId, amounts });
      if (result.error) setError(result.error);
      else setEditing(false);
    });
  };

  if (item.confirmed && !editing) {
    return (
      <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-mute">
        <span>
          Your books start on {day} with{" "}
          <span className="figures font-medium text-ink">
            {money(item.accounts.reduce((sum, a) => sum + Math.round(Number(a.saved ?? 0) * 100), 0) / 100)}
          </span>{" "}
          in {item.cashAccountName}.
        </span>
        {canConfirm ? (
          <button type="button" onClick={() => setEditing(true)} className={btnLink}>
            Change
          </button>
        ) : null}
      </p>
    );
  }

  if (!canConfirm) {
    return <p className="text-[13px] text-mute">A board admin needs to confirm what {item.cashAccountName} held on {day}.</p>;
  }

  if (known && !editing) {
    return (
      <div>
        {one ? (
          <p className="text-[15px] text-ink">
            On {day} your account held <span className="figures font-bold">{money(item.accounts[0].suggested!)}</span>. Is that right?
          </p>
        ) : (
          <>
            <p className="text-[15px] text-ink">On {day} your accounts held these amounts. Is that right?</p>
            <ul className="mt-2 max-w-md divide-y divide-line text-[14px] text-ink">
              {item.accounts.map((a) => (
                <li key={a.id} className="flex items-baseline justify-between gap-4 py-1.5">
                  <span className="min-w-0 break-words">{nameOf(a)}</span>
                  <span className="figures shrink-0 font-bold">{money(a.suggested!)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className={hintClass}>
          Worked back from today&rsquo;s bank balance, before that day&rsquo;s transactions. Your bank statement for that month shows it too.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={pending}
            onClick={() => save(Object.fromEntries(item.accounts.map((a) => [a.id, a.suggested!])))}
            className={btnPrimary}
          >
            {pending ? "Saving…" : "Yes, that’s right"}
          </button>
          <button type="button" disabled={pending} onClick={() => setEditing(true)} className={btnLink}>
            No, change it
          </button>
        </div>
        {error ? <p role="alert" className={`mt-2 ${errorClass}`}>{error}</p> : null}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(values);
      }}
    >
      <p className="text-[15px] text-ink">
        What did your {one ? "account" : "accounts"} hold at the start of {day}?
      </p>
      <p className={hintClass}>
        {known || item.confirmed
          ? "Use the opening balance on your bank statement for that month."
          : "Walkup can’t work this out from what your bank sent. Use the opening balance on your bank statement for that month."}
      </p>
      <div className="mt-3 max-w-xs space-y-3">
        {item.accounts.map((a) => (
          <div key={a.id}>
            <label htmlFor={`start-${a.id}`} className={labelClass}>
              {nameOf(a)}
            </label>
            <input
              id={`start-${a.id}`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={values[a.id] ?? ""}
              onChange={(e) => setValues({ ...values, [a.id]: e.target.value })}
              className={inputClass}
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Save"}
        </button>
        {known || item.confirmed ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setEditing(false);
              setError(null);
            }}
            className={btnLink}
          >
            Cancel
          </button>
        ) : null}
      </div>
      {item.confirmed ? <p className={hintClass}>Changing it reverses the old entry and records the new one. Both stay in your ledger.</p> : null}
      {error ? <p role="alert" className={`mt-2 ${errorClass}`}>{error}</p> : null}
    </form>
  );
}
