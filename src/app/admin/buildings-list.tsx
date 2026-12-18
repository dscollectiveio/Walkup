"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { filterBuildings, sortBuildings, STATUS_LABEL, type AdminBuilding, type SortKey, type StatusKey } from "@/lib/admin/buildings";
import { FlagPill, StatusPill } from "./status-pill";

const NEW_DAYS = 7;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
const STATUS_ORDER: StatusKey[] = ["active", "trialing", "comped", "past_due", "grace", "read_only", "none", "deleted"];

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: "name", label: "Building" },
  { key: "status", label: "Status" },
  { key: "subscription", label: "Subscription" },
  { key: "endsOn", label: "Renews or ends" },
  { key: "units", label: "Units", className: "text-right" },
  { key: "lastSignIn", label: "Last sign-in" },
];

/**
 * View 1: every building in one table. Search by building, city or a person's name or email; filter by status; sort by
 * any column. A row opens the building (view 2). Flagged buildings come first until a column is chosen.
 */
export function BuildingsList({ rows, now }: { rows: AdminBuilding[]; now: number }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusKey | "all" | "flagged">("all");
  const [sort, setSort] = useState<SortKey>("attention");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const live = rows.filter((r) => !r.deleted);
  const fresh = live.filter((r) => now - Date.parse(r.createdAt) < NEW_DAYS * 86_400_000).length;
  const counts = useMemo(() => {
    const c = new Map<StatusKey, number>();
    for (const r of rows) c.set(r.status, (c.get(r.status) ?? 0) + 1);
    return c;
  }, [rows]);
  const flagged = live.filter((r) => r.flags.length > 0);
  const shown = useMemo(() => sortBuildings(filterBuildings(rows, { q, status }), { sort, dir }), [rows, q, status, sort, dir]);

  const choose = (key: SortKey) => {
    if (key === sort) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSort(key);
      setDir(key === "name" || key === "status" || key === "subscription" ? "asc" : "desc");
    }
  };

  return (
    <div className="space-y-5">
      <section aria-label="Totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Buildings" value={live.length} />
        <Tile label={`New in the last ${NEW_DAYS} days`} value={fresh} />
        <Tile label="Units across all buildings" value={live.reduce((n, r) => n + r.units, 0)} />
        <Tile label="Need attention" value={flagged.length} tone={flagged.length ? "warn" : undefined} />
      </section>

      {flagged.length > 0 ? (
        <section aria-label="Needs attention" className="overflow-hidden rounded-xl border border-line bg-paper">
          <h2 className="band bg-ink px-5 py-2.5 eyebrow text-paper">Needs attention</h2>
          <ul className="divide-y divide-line">
            {sortBuildings(flagged, { sort: "attention", dir: "desc" }).map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2.5 text-[13px]">
                  <Link href={`/admin/buildings/${r.id}`} className="font-medium text-ink underline underline-offset-2">
                    {r.name}
                  </Link>
                  {r.flags.map((f) => (
                    <FlagPill key={f.key} label={f.label} severity={f.severity} />
                  ))}
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <span className="sr-only">Search buildings</span>
          <Search size={15} strokeWidth={1.6} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search building, city, person or email"
            className="w-full rounded-lg border border-line-strong bg-paper py-2 pl-9 pr-3 text-[16px] text-ink sm:text-[13px]"
          />
        </label>
        <label className="flex items-center gap-2 text-[13px] text-mute">
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusKey | "all" | "flagged")} className="rounded-lg border border-line-strong bg-paper px-2.5 py-2 text-[16px] text-ink sm:text-[13px]">
            <option value="all">All ({rows.length})</option>
            <option value="flagged">Needs attention ({flagged.length})</option>
            {STATUS_ORDER.filter((s) => counts.get(s)).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]} ({counts.get(s)})
              </option>
            ))}
          </select>
        </label>
        <p className="text-[12px] text-mute" aria-live="polite">
          Showing {shown.length} of {rows.length}
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-line bg-paper px-5 py-8 text-center text-mute">No buildings yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-paper">
          <table className="w-full min-w-[860px] text-[13px]">
            <thead>
              <tr className="band bg-ink text-left text-[11px] uppercase tracking-wide text-paper">
                {COLUMNS.map((c) => (
                  <th key={c.key} scope="col" aria-sort={sort === c.key ? (dir === "asc" ? "ascending" : "descending") : "none"} className={`px-4 py-2.5 font-medium ${c.className ?? ""}`}>
                    <button type="button" onClick={() => choose(c.key)} className="inline-flex items-center gap-1 uppercase tracking-wide hover:underline max-sm:min-h-[44px]">
                      {c.label}
                      {sort === c.key ? (dir === "asc" ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />) : <ArrowUpDown size={12} aria-hidden="true" className="opacity-60" />}
                    </button>
                  </th>
                ))}
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Flags
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr>
                  <td colSpan={COLUMNS.length + 1} className="px-4 py-8 text-center text-mute">
                    No building matches.
                  </td>
                </tr>
              ) : (
                shown.map((r) => {
                  const isNew = !r.deleted && now - Date.parse(r.createdAt) < NEW_DAYS * 86_400_000;
                  return (
                    <tr key={r.id} onClick={() => router.push(`/admin/buildings/${r.id}`)} className={`cursor-pointer border-b border-line last:border-0 hover:bg-fill ${r.deleted ? "opacity-70" : ""}`}>
                      <td className="px-4 py-3 align-top">
                        <Link href={`/admin/buildings/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-ink underline-offset-2 hover:underline">
                          {r.name}
                        </Link>
                        {isNew ? <span className="ml-2 rounded-full bg-brass px-2 py-0.5 text-[11px] font-semibold text-on-brass">New</span> : null}
                        <div className="text-[12px] text-mute">{[r.city, r.state].filter(Boolean).join(", ") || "Location not set"}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <StatusPill status={r.status} />
                      </td>
                      <td className="px-4 py-3 align-top text-ink">{r.subscription}</td>
                      <td className="px-4 py-3 align-top text-ink">{day(r.endsOn) || <span className="text-mute">None</span>}</td>
                      <td className="figures px-4 py-3 text-right align-top text-ink">{r.units}</td>
                      <td className="px-4 py-3 align-top text-ink">{r.lastSignInAt ? day(r.lastSignInAt) : <span className="text-mute">Never</span>}</td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap gap-1">
                          {r.flags.length === 0 ? <span className="text-mute">None</span> : r.flags.map((f) => <FlagPill key={f.key} label={f.label} severity={f.severity} />)}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className="rounded-xl border border-line bg-paper px-5 py-4">
      <p className="text-[12px] font-medium uppercase tracking-wide text-mute">{label}</p>
      <p className={`figures mt-1 text-[24px] font-bold ${tone === "warn" ? "text-warning-text" : "text-ink"}`}>{value}</p>
    </div>
  );
}
