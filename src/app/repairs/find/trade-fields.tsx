"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { inputClass, labelClass } from "@/components/repairs/styles";
import { SEARCHABLE_TRADES } from "@/lib/contractors/trades";

const bubble =
  "inline-flex min-h-[44px] sm:min-h-[40px] cursor-pointer items-center rounded-full border border-line-strong bg-paper px-4 text-[13px] font-medium text-ink hover:bg-fill has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-paper has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brass";

/**
 * The "Kind of work" choice as bubbles, two rows showing and the rest behind an "[N] more" chip.
 * Above them an optional box takes the job in the board's own words; when it has words in it, those
 * are what Walkup searches Google for (the same as the old "Describe Scope of Work" bubble), so the
 * box says what leaves the building.
 */
/** Two rows of bubbles: each is 2.5rem tall with a 0.5rem gap. */
const TWO_ROWS_PX = 88;

export function TradeFields({ current, phrase }: { current: string | null; phrase: string }) {
  const [trade, setTrade] = useState(current && current !== "other" ? current : "");
  const [words, setWords] = useState(current === "other" ? phrase : "");
  const [expanded, setExpanded] = useState(false);
  const [hidden, setHidden] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const described = words.trim().length > 0;

  // "[N] more" shows only when the bubbles run past two rows. The observer's first callback gives the
  // starting measurement.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const past = Array.from(el.children).filter((c) => (c as HTMLElement).offsetTop >= TWO_ROWS_PX - 4).length;
      setHidden(past);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Always starts condensed. The kind of work already chosen moves to the front so it stays in view.
  const trades = [...SEARCHABLE_TRADES].sort((x, y) => Number(y.slug === current) - Number(x.slug === current));
  const toggleChip = `${bubble} gap-1 !border-transparent !bg-transparent px-2 font-medium text-ink underline-offset-2 hover:!bg-fill`;

  return (
    <div className="w-full space-y-3">
      <div className="max-w-xl">
        <label htmlFor="find-scope" className={labelClass}>
          Describe the job (optional)
        </label>
        <input
          id="find-scope"
          name="phrase"
          maxLength={80}
          value={words}
          onChange={(e) => setWords(e.target.value)}
          placeholder="e.g. radiator in the front room stays cold"
          className={inputClass}
        />
        <p className="mt-1 text-[12px] text-mute">
          {described
            ? "Walkup searches Google for these words near your building. Letters only, no names or numbers."
            : "Your own words. If you fill this in, it replaces the kind of work below."}
        </p>
      </div>
      {described ? <input type="hidden" name="trade" value="other" /> : null}
      <fieldset>
        <legend className={labelClass}>Kind of work</legend>
        <div className="relative mt-2">
          <div ref={box} className={`flex flex-wrap gap-2 ${hidden > 0 && !expanded ? "pr-28" : ""} ${expanded ? "" : "max-h-[5.5rem] overflow-hidden"}`}>
            {trades.map((t) => (
              <label key={t.slug} className={bubble}>
                <input
                  type="radio"
                  name={described ? undefined : "trade"}
                  value={t.slug}
                  checked={!described && trade === t.slug}
                  onChange={() => {
                    setTrade(t.slug);
                    setWords("");
                  }}
                  required={!described}
                  className="sr-only"
                />
                {t.label}
              </label>
            ))}
            {expanded ? (
              <button type="button" aria-expanded onClick={() => setExpanded(false)} className={toggleChip}>
                Show fewer
                <ChevronUp size={15} strokeWidth={2.2} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {hidden > 0 && !expanded ? (
            <button type="button" aria-expanded={false} onClick={() => setExpanded(true)} className={`${toggleChip} absolute bottom-0 right-0`}>
              {hidden} more
              <ChevronDown size={15} strokeWidth={2.2} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </fieldset>
    </div>
  );
}
