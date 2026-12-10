"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { addEntry, historyLabel, parseHistory, recentLabel, type HistoryEntry } from "@/lib/contractors/search-history";

const KEY = "walkup:find-history";
const EVENT = "walkup:find-history-changed";

function read(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * "Recent:" chips for the searches this person has run, kept in their own browser
 * (nothing is sent anywhere). A chip runs it again. The search on the page now is added to the
 * list as it opens; the list shows only searches for the same problem or job. Storage being
 * unavailable just means there is no history.
 */
export function PreviousSearches({ job, current }: { job: string; current: Omit<HistoryEntry, "at"> | null }) {
  const raw = useSyncExternalStore(
    (notify) => {
      window.addEventListener(EVENT, notify);
      window.addEventListener("storage", notify);
      return () => {
        window.removeEventListener(EVENT, notify);
        window.removeEventListener("storage", notify);
      };
    },
    read,
    () => null,
  );
  const entries = useMemo(() => parseHistory(raw).filter((e) => e.job === job), [raw, job]);

  // Remember the search on the page, once per distinct search.
  const href = current?.href ?? null;
  useEffect(() => {
    if (!current) return;
    try {
      const next = addEntry(parseHistory(read()), { ...current, at: new Date().toISOString() });
      window.localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(EVENT));
    } catch {
      /* storage unavailable: no history */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href]);

  function clear() {
    try {
      const rest = parseHistory(read()).filter((e) => e.job !== job);
      window.localStorage.setItem(KEY, JSON.stringify(rest));
      window.dispatchEvent(new Event(EVENT));
    } catch {
      /* nothing to clear */
    }
  }

  if (entries.length === 0) return null;
  const chip =
    "inline-flex min-h-[44px] sm:min-h-[32px] items-center rounded-full border border-line-strong bg-paper px-3 text-[12px] font-medium text-ink hover:bg-fill";
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
      <span className="text-[12px] text-mute">Recent:</span>
      {entries.slice(0, 4).map((e) => (
        <Link key={e.href} href={e.href} title={historyLabel(e)} className={chip}>
          {recentLabel(e)}
        </Link>
      ))}
      <button type="button" onClick={clear} className="inline-flex min-h-[44px] items-center px-1 text-[12px] font-medium text-ink underline underline-offset-2 hover:text-ink-mid sm:min-h-[32px]">
        Clear
      </button>
    </div>
  );
}
