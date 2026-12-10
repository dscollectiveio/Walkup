"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { loadUnitTimeline, type UnitTimeline as Timeline } from "./unit-timeline-actions";
import { markSentByHand } from "./email-actions";
import type { Balance } from "@/lib/dues/timeline";

const SHOWN = 6;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Mar 4", and the year only outside the current one. */
const dayLabel = (iso: string, today: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}${String(y) === today.slice(0, 4) ? "" : `, ${y}`}`;
};
const money = (cents: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);

const textLink = "text-ink underline underline-offset-2 hover:no-underline disabled:opacity-50";
const headingCls = "text-[11px] font-medium uppercase tracking-wide text-mute";

/**
 * A row is a grid. From the small breakpoint up: date, description, amount, balance after. On a phone the date and
 * description share the first line and the amount and balance sit under it.
 */
const rowCls = "grid grid-cols-[3.25rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-0.5 py-2 sm:grid-cols-[4.5rem_minmax(0,1fr)_5.5rem_8rem]";
const moneyCellsCls = "col-start-2 flex items-baseline justify-between gap-3 sm:contents";

function BalanceText({ balance }: { balance: Balance }) {
  if (balance.kind === "paid") return <span className="font-medium text-good-text">Paid</span>;
  if (balance.kind === "credit") return <span className="font-medium text-good-text">{money(balance.cents)} credit</span>;
  return <span className={balance.pastDue ? "font-semibold text-bad" : "text-mute"}>{money(balance.cents)}</span>;
}

/**
 * One unit's dated list: what is coming up, then everything that has happened, newest first, with the balance after
 * each money line. Loaded when the unit is opened, so the page does not read every unit's history up front.
 */
export function UnitTimeline({ unitId, canMark }: { unitId: string; canMark: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<Timeline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await loadUnitTimeline(unitId);
    if ("error" in res) setError(res.error);
    else {
      setError(null);
      setData(res.timeline);
    }
  }, [unitId]);

  useEffect(() => {
    let cancelled = false;
    loadUnitTimeline(unitId).then((res) => {
      if (cancelled) return;
      if ("error" in res) setError(res.error);
      else setData(res.timeline);
    });
    return () => {
      cancelled = true;
    };
  }, [unitId]);

  const markSent = async (id: string) => {
    setBusy(id);
    const res = await markSentByHand(id);
    setBusy(null);
    if ("error" in res) setError(res.error);
    else {
      await load();
      router.refresh();
    }
  };

  if (error) {
    return (
      <p role="alert" className="text-bad-text">
        {error}
      </p>
    );
  }
  if (data === null) return <p className="text-mute">Loading…</p>;

  const rows = all ? data.history : data.history.slice(0, SHOWN);
  const more = data.history.length - SHOWN;

  return (
    <div className="space-y-4">
      {data.comingUp.length > 0 ? (
        <section aria-label="Coming up">
          <h4 className={headingCls}>Coming up</h4>
          <ol className="mt-1 divide-y divide-line">
            {data.comingUp.map((c) => (
              <li key={c.key} className={`${rowCls} text-mute`}>
                <span>{dayLabel(c.date, data.today)}</span>
                <span className="min-w-0">{c.text}</span>
                <div className={moneyCellsCls}>
                  <span className="figures sm:text-right">{money(c.amountCents)}</span>
                  <span className="hidden sm:block" />
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section aria-label="History">
        <div className="flex items-baseline justify-between sm:grid sm:grid-cols-[4.5rem_minmax(0,1fr)_5.5rem_8rem] sm:gap-x-3">
          <h4 className={`${headingCls} sm:col-span-3`}>History</h4>
          {data.history.length > 0 ? <span className={`${headingCls} hidden sm:block sm:text-right`}>Balance</span> : null}
        </div>
        {data.history.length === 0 ? (
          <p className="mt-1 text-mute">Nothing yet.</p>
        ) : (
          <>
            <ol className="mt-1 divide-y divide-line">
              {rows.map((r) => (
                <li key={r.key} className={rowCls}>
                  <span className="text-mute">{dayLabel(r.date, data.today)}</span>
                  <span className="min-w-0 text-ink">
                    {r.text}
                    {r.by ? <span className="text-mute"> · {r.by}</span> : null}
                    {r.draftId && canMark ? (
                      <>
                        <span className="text-mute"> · </span>
                        <button type="button" disabled={busy === r.draftId} onClick={() => markSent(r.draftId!)} className={textLink}>
                          Mark as sent
                        </button>
                      </>
                    ) : null}
                  </span>
                  {r.amountCents !== null && r.balance ? (
                    <div className={moneyCellsCls}>
                      <span className="figures text-ink sm:text-right">{money(r.amountCents)}</span>
                      <span className="figures sm:text-right">
                        <BalanceText balance={r.balance} />
                      </span>
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
            {more > 0 ? (
              <button type="button" onClick={() => setAll((v) => !v)} className={`${textLink} mt-1 inline-flex min-h-[44px] items-center sm:min-h-0`}>
                {all ? "Show fewer" : `Show ${more} more`}
              </button>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
