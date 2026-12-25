"use client";

import { useState, useTransition, type ReactNode } from "react";
import { applySuggestedBudget } from "./actions";
import { btnLink, btnPrimary } from "@/components/repairs/styles";

const BUMPS = [0, 2, 3, 5] as const;
const usd = (dollars: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(dollars);

/**
 * This year's budget as a draft: every category, filled in from last year's
 * budget (or last year's spending when there was no budget). The board
 * changes any number and accepts it in one click. Nothing is saved before that.
 */
export function SuggestedBudget({
  associationId,
  fiscalYearId,
  fundId,
  priorLabel,
  source,
  lines,
  blank,
}: {
  associationId: string;
  fiscalYearId: string;
  fundId: string;
  priorLabel: string;
  source: "budget" | "actuals";
  /** Every category; 0 when last year had nothing for it. */
  lines: { accountId: string; name: string; amountCents: number }[];
  /** The empty budget, for a board that would rather start over. */
  blank: ReactNode;
}) {
  const [bump, setBump] = useState<(typeof BUMPS)[number]>(0);
  // Only what was typed; everything else follows last year and the percent.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [startBlank, setStartBlank] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (startBlank) {
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => setStartBlank(false)} className={btnLink}>
          Back to the draft from {priorLabel}
        </button>
        {blank}
      </div>
    );
  }

  const digitsFor = (l: (typeof lines)[number]) => {
    if (l.accountId in typed) return typed[l.accountId];
    const dollars = Math.round((l.amountCents * (100 + bump)) / 10_000);
    return dollars > 0 ? String(dollars) : "";
  };
  const total = lines.reduce((sum, l) => sum + Number(digitsFor(l) || 0), 0);

  const accept = () =>
    start(async () => {
      setError(null);
      const r = await applySuggestedBudget({
        associationId,
        fiscalYearId,
        fundId,
        lines: lines.filter((l) => Number(digitsFor(l)) > 0).map((l) => ({ accountId: l.accountId, amount: Number(digitsFor(l)) })),
      });
      if (r.error) setError(r.error);
    });

  return (
    <div className="text-[13px]">
      <p className="font-medium text-ink">Draft from {source === "budget" ? `your ${priorLabel} budget` : `what you spent in ${priorLabel}`}</p>
      <p className="mt-0.5 text-[12px] text-mute">Change any number. Nothing is saved until you accept it, and you can edit it afterwards.</p>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-mute">Raise everything by</span>
        <div className="inline-flex rounded-full border border-line bg-paper p-0.5">
          {BUMPS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBump(b)}
              aria-pressed={bump === b}
              className={`min-h-[44px] rounded-full px-3 py-1 font-medium sm:min-h-[32px] sm:px-2.5 ${bump === b ? "bg-ink text-paper" : "text-mute hover:text-ink"}`}
            >
              {b === 0 ? "none" : `${b}%`}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-3 divide-y divide-line border-t border-line">
        {lines.map((l) => {
          const digits = digitsFor(l);
          return (
            <li key={l.accountId} className="flex items-center justify-between gap-3 py-1.5">
              <label htmlFor={`draft-${l.accountId}`} className="min-w-0 break-words text-ink">
                {l.name}
              </label>
              <input
                id={`draft-${l.accountId}`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={digits === "" ? "" : `$${Number(digits).toLocaleString("en-US")}`}
                placeholder="None"
                onChange={(e) => setTyped((t) => ({ ...t, [l.accountId]: e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 9) }))}
                className="figures min-h-[44px] w-28 shrink-0 border-b border-line-strong bg-transparent px-2 text-right text-[16px] font-medium text-ink placeholder:font-normal placeholder:text-mute-soft sm:min-h-[36px] sm:text-[13px]"
              />
            </li>
          );
        })}
      </ul>
      <div className="flex justify-between gap-3 border-t-[1.5px] border-ink py-2.5 font-semibold text-ink">
        <span>Total for the year</span>
        <span className="figures px-2">{usd(total)}</span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" disabled={pending || total === 0} onClick={accept} className={btnPrimary}>
          {pending ? "Saving…" : "Accept this budget"}
        </button>
        <button type="button" onClick={() => setStartBlank(true)} className={btnLink}>
          Start from blank instead
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[12px] text-bad-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
