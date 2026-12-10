"use client";

import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { Search } from "lucide-react";
import { CONTRACTOR_SORTS, SORT_LABEL, type DirectoryHome, type DirectoryParams } from "@/lib/contractors/directory";

/**
 * The contractors search and filter row, set inside the Your contractors card. A plain GET form, so every result is a
 * link: the search runs as you type (after a short pause), the selects apply as soon as they change, and "Show archived"
 * is a text link that flips the filter.
 */
export function ContractorFilters({
  params,
  mainTrades,
  moreTrades,
  archivedCount,
  showRating,
  clearHref,
  home,
  archivedHref,
}: {
  params: DirectoryParams;
  mainTrades: { slug: string; label: string }[];
  moreTrades: { slug: string; label: string }[];
  archivedCount: number;
  /** The rating select appears once any contractor has a rating (or a rating filter is already set). */
  showRating: boolean;
  /** Set when any filter or the sort is not the default. */
  clearHref: string | null;
  /** The page the form submits to, and the query it keeps. */
  home: DirectoryHome;
  /** Where "Show archived" / "Hide archived" goes. */
  archivedHref: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ids = { q: useId(), trade: useId(), status: useId(), sort: useId() };
  const submit = () => form.current?.requestSubmit();
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const onType = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(submit, 250);
  };
  const field =
    "block min-h-[44px] sm:min-h-[34px] w-full rounded-md border border-line-strong bg-paper px-2.5 text-[16px] text-ink sm:text-[13px]";
  const link = "inline-flex min-h-[44px] sm:min-h-[34px] items-center whitespace-nowrap px-1 text-[13px] font-medium text-ink underline underline-offset-2 hover:text-ink-mid";

  return (
    <form ref={form} action={home.path} method="get" className="flex flex-wrap items-center gap-2 px-5 py-3">
      {home.keep.map(([k, v], i) => (
        <input key={`${k}-${i}`} type="hidden" name={k} value={v} />
      ))}
      {params.archived ? <input type="hidden" name="archived" value="1" /> : null}
      {!showRating && params.status ? <input type="hidden" name="status" value={params.status} /> : null}

      <div className="relative min-w-[12rem] flex-[3_1_14rem]">
        <label htmlFor={ids.q} className="sr-only">
          Search contractors
        </label>
        <Search size={15} strokeWidth={1.8} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
        <input
          id={ids.q}
          name="q"
          type="search"
          defaultValue={params.q}
          onChange={onType}
          placeholder="Name, contact or kind of work"
          className={`${field} pl-8`}
        />
      </div>

      <div className="min-w-[9rem] flex-[1_1_9rem]">
        <label htmlFor={ids.trade} className="sr-only">
          Kind of work
        </label>
        <select id={ids.trade} name="work" defaultValue={params.trades[0] ?? ""} onChange={submit} className={field}>
          <option value="">All kinds</option>
          {mainTrades.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.label}
            </option>
          ))}
          {moreTrades.length > 0 ? (
            <optgroup label="Other kinds of work">
              {moreTrades.map((t) => (
                <option key={t.slug} value={t.slug}>
                  {t.label}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </div>

      {showRating ? (
        <div className="min-w-[8rem] flex-[1_1_8rem]">
          <label htmlFor={ids.status} className="sr-only">
            Rating
          </label>
          <select id={ids.status} name="status" defaultValue={params.status ?? ""} onChange={submit} className={field}>
            <option value="">Any rating</option>
            <option value="preferred">Preferred</option>
            <option value="okay">Okay</option>
            <option value="do_not_use">Do not use</option>
          </select>
        </div>
      ) : null}

      <div className="min-w-[9rem] flex-[1_1_9rem]">
        <label htmlFor={ids.sort} className="sr-only">
          Sort by
        </label>
        <select id={ids.sort} name="sort" defaultValue={params.sort} onChange={submit} className={field}>
          {CONTRACTOR_SORTS.map((s) => (
            <option key={s} value={s}>
              {SORT_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      {archivedCount > 0 || params.archived ? (
        <Link href={archivedHref} className={link}>
          {params.archived ? "Hide archived" : `Show archived (${archivedCount})`}
        </Link>
      ) : null}
      {clearHref ? (
        <Link href={clearHref} className={link}>
          Clear
        </Link>
      ) : null}
      {/* Enter still searches when scripts are off. */}
      <button type="submit" className="sr-only">
        Search
      </button>
    </form>
  );
}
