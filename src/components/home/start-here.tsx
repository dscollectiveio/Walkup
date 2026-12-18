import Link from "next/link";
import type { NeedsYouItem } from "@/lib/home/needs-you";
import { syncedAgo } from "@/lib/dates";
import { SyncNowLink } from "./sync-now-link";
import { SetupDialog } from "./setup-dialog";

const BUTTON =
  "inline-flex min-h-[44px] items-center justify-center rounded-md bg-brass px-5 text-[14px] font-bold text-on-brass transition-[filter] hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper";

/**
 * The top of the Dashboard: the first job named, the rest queued, and setup progress, in one panel. Built from the list
 * lib/home/needs-you.ts returns, so a row exists only when its condition is true. Zero rows: a plain "nothing needs you".
 */
export function StartHere({
  items,
  lastSyncedAt,
  bankConnected,
  syncIds,
  setup,
  setupGuide,
  nextDeadline = null,
}: {
  items: NeedsYouItem[];
  /** The last time any connected bank finished syncing, or null if none has. */
  lastSyncedAt: string | null;
  bankConnected: boolean;
  /** Connections a board admin may sync from here; empty hides "Sync now". */
  syncIds: string[];
  /** Setup progress, or null when setup is complete or not the viewer's. */
  setup: { done: number; total: number } | null;
  /** The full setup guide, opened by "Continue setup". */
  setupGuide: React.ReactNode;
  /** The soonest dated deadline, shown on a quiet day so it still points somewhere; null when there is none. */
  nextDeadline?: string | null;
}) {
  const [first, ...rest] = items;
  const pct = setup && setup.total > 0 ? Math.round((setup.done / setup.total) * 100) : 0;
  const syncText = bankConnected ? (lastSyncedAt ? `Bank ${syncedAgo(lastSyncedAt)}` : "Bank not synced yet") : null;

  const continueSetup = setup ? <SetupDialog>{setupGuide}</SetupDialog> : null;

  const progress = setup ? (
    <div className="flex items-center gap-4">
      <span className="shrink-0 text-[13px]">
        Setup: {setup.done} of {setup.total} steps done
      </span>
      <span
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={setup.total}
        aria-valuenow={setup.done}
        aria-label="Setup progress"
        className="h-1.5 min-w-[60px] flex-1 overflow-hidden rounded-full bg-paper/20"
      >
        <span className="block h-full rounded-full bg-brass" style={{ width: `${pct}%` }} />
      </span>
      {continueSetup}
    </div>
  ) : null;

  if (!first) {
    return (
      <section aria-label="Start here" className="overflow-hidden rounded-xl border border-line bg-paper">
        <p className="px-7 py-6 text-[16px] font-semibold text-ink">Nothing needs you right now.</p>
        {nextDeadline ? <p className="-mt-3 px-7 pb-5 text-[14px] text-mute">{nextDeadline}</p> : null}
        {setup ? (
          <div className="border-t border-line bg-fill px-7 py-3 text-ink [&_button]:text-ink">{progressOnLight(setup, pct, continueSetup)}</div>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-label="Start here" className="band overflow-hidden rounded-lg bg-ink text-paper">
      <div className="grid lg:grid-cols-[57fr_43fr]">
        <div className="p-7">
          <p className="text-[12px] font-bold uppercase tracking-[0.1em] text-brass">
            Start here · 1 of {items.length}
          </p>
          <h2 className="mt-2 text-[30px] font-bold leading-tight tracking-tight">{first.title}</h2>
          {first.line ? <p className="mt-2 text-[15px] text-ondark-mute">{first.line}</p> : null}
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1">
            <Link href={first.href} className={BUTTON}>
              {first.action}
            </Link>
            {syncText ? (
              <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-ondark-mute">
                <span>{syncText}</span>
                {syncIds.length > 0 ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <SyncNowLink connectionIds={syncIds} />
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
        </div>
        {rest.length > 0 ? (
          <div className="bg-ink-mid px-7 py-6">
            <p className="text-[12px] font-bold uppercase tracking-[0.1em] text-ondark-mute">Up next</p>
            <ul className="mt-2">
              {rest.map((r) => (
                <li key={r.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-paper/20 py-2 last:border-0">
                  <span className="min-w-0 text-[14px]">{r.title}</span>
                  <Link href={r.href} className="inline-flex min-h-[44px] shrink-0 items-center text-[14px] font-bold text-paper underline underline-offset-2 hover:no-underline">
                    {r.action}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {progress ? <div className="bg-black/20 px-7 py-3 text-paper">{progress}</div> : null}
    </section>
  );
}

/** The setup strip under the white "nothing needs you" card (the navy footer would sit on white here). */
function progressOnLight(setup: { done: number; total: number }, pct: number, continueSetup: React.ReactNode) {
  return (
    <div className="flex items-center gap-4">
      <span className="shrink-0 text-[13px]">
        Setup: {setup.done} of {setup.total} steps done
      </span>
      <span
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={setup.total}
        aria-valuenow={setup.done}
        aria-label="Setup progress"
        className="h-1.5 min-w-[60px] flex-1 overflow-hidden rounded-full bg-line"
      >
        <span className="block h-full rounded-full bg-brass" style={{ width: `${pct}%` }} />
      </span>
      {continueSetup}
    </div>
  );
}
