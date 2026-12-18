import Link from "next/link";
import { formatMoney } from "@/lib/tax/form1120h";
import { ReserveTargetForm } from "./reserve-target-form";

/**
 * "Where the association stands": the three cash figures, and how the reserve is doing against its target. The
 * money lives here once; the first job lives in the Start here panel above it.
 */
export function Standing({
  totalCents,
  operatingCents,
  reserveCents,
  reserveTarget, // display-only: drives a meter, not a ledger figure
  canSetTarget,
  source = "books",
}: {
  totalCents: number;
  operatingCents: number;
  reserveCents: number;
  reserveTarget: number | null;
  canSetTarget: boolean;
  /** Where the balances come from: the bank (the source of truth), or the books when no bank is connected. */
  source?: "bank" | "books";
}) {
  const targetCents = reserveTarget ? Math.round(reserveTarget * 100) : null;
  // Rounded down, so 99.6% never reads as "100% of the target" while money is still to go.
  const labelPct = targetCents && targetCents > 0 ? Math.max(0, Math.floor((reserveCents / targetCents) * 100)) : null;
  const barPct = labelPct === null ? 0 : Math.min(100, labelPct);
  const remainingCents = targetCents ? Math.max(0, targetCents - reserveCents) : 0;

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-paper">
      <header className="flex min-h-[4rem] shrink-0 flex-col justify-center rounded-t-[7px] band bg-ink px-5 py-3">
        <h2 className="eyebrow text-paper">Where the association stands</h2>
        <p className="mt-0.5 text-[12px] text-ondark-mute">
          {source === "bank" ? "Your bank's balance across all accounts" : "Balance across all accounts, from the books"}
        </p>
      </header>

      <div className="flex flex-col gap-4 px-5 py-4">
        <dl className="grid grid-cols-3 gap-3 text-center">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-[0.07em] text-section-label">
              {source === "bank" ? (
                <Link href="/bank-feed#bank-balance" className="underline-offset-2 hover:underline" title="See each account on the Bank Feed">
                  Bank balance
                </Link>
              ) : (
                "Total balance"
              )}
            </dt>
            <dd className="figures mt-1 text-[18px] font-bold text-ink">{formatMoney(totalCents)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-[0.07em] text-section-label">Day-to-day</dt>
            <dd className="figures mt-1 text-[18px] font-bold text-ink">{formatMoney(operatingCents)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-[0.07em] text-section-label">Reserve</dt>
            <dd className="figures mt-1 text-[18px] font-bold text-ink">{formatMoney(reserveCents)}</dd>
          </div>
        </dl>

        <div className="border-t border-line pt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="text-[12px] font-semibold text-ink">Reserve fund</h3>
            <p className="text-[12px] text-mute">
              {labelPct !== null ? (
                <>
                  <span className="figures text-ink">{formatMoney(reserveCents)}</span> of <span className="figures">{formatMoney(targetCents ?? 0)}</span> target ·{" "}
                  {remainingCents > 0 ? `${formatMoney(remainingCents)} to go` : "Target met"}
                </>
              ) : (
                "No target set"
              )}
            </p>
          </div>
          {labelPct !== null ? (
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={barPct}
              aria-label={`The reserve is ${labelPct}% of its target`}
              className="mt-2 h-2 overflow-hidden rounded-full bg-line"
            >
              <div className="h-full rounded-full bg-moss" style={{ width: `${barPct}%` }} />
            </div>
          ) : null}
          {canSetTarget ? (
            <div className="mt-2 flex">
              <ReserveTargetForm currentTarget={reserveTarget} label={null} />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
