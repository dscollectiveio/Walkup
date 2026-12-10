"use client";

import Link from "next/link";
import { useState } from "react";
import { HEADER_BUTTON } from "@/components/ui";

/**
 * The one card for a search that has been run: "Found Nearby", with what was searched for under the title and the
 * results below it. "Update search" opens the search settings inside the card; "Start over" goes back to a blank
 * search. Both are always in the header. The settings stay mounted while closed, so nothing in them is lost.
 */
export function FoundNearbyCard({
  startOverHref,
  summary,
  settings,
  children,
}: {
  startOverHref: string;
  /** What this search is for: kind of work, where, what matters, what narrows it. */
  summary: React.ReactNode;
  /** The search settings form. */
  settings: React.ReactNode;
  children: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <section className="rounded-xl border border-line bg-paper">
      <header className="rounded-t-[7px] band bg-ink px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 className="eyebrow text-paper">Found Nearby</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={HEADER_BUTTON}>
              {editing ? "Close settings" : "Update search"}
            </button>
            <Link href={startOverHref} className={HEADER_BUTTON}>
              Start over
            </Link>
          </div>
        </div>
      </header>
      <div className="space-y-4 px-5 py-4">
        <div>{summary}</div>
        <div hidden={!editing} className="border-t border-line pt-4">
          {settings}
        </div>
        {children}
      </div>
    </section>
  );
}
