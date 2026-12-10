"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export interface PeriodOption {
  key: string;
  /** e.g. "October 2026" */
  label: string;
  /** e.g. "Last month" */
  hint: string;
}

const control =
  "min-h-[44px] rounded-md border border-line-strong bg-paper px-3 text-[16px] text-ink sm:min-h-9 sm:text-[13px]";

/**
 * One control for the statement period: a dropdown of the presets (each named by the period it covers) with
 * "Custom range…" at the end, which reveals two dates and an Apply button in place.
 */
export function PeriodPicker({ options, activeKey, from, to, invalidCustom }: { options: PeriodOption[]; activeKey: string; from: string; to: string; invalidCustom: boolean }) {
  const router = useRouter();
  const [custom, setCustom] = useState(activeKey === "custom" || invalidCustom);
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const valid = start !== "" && end !== "" && end >= start;

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="period" className="block text-[12px] font-medium text-ink">
          Period
        </label>
        <select
          id="period"
          className={`${control} mt-1 min-w-[14rem]`}
          value={custom ? "custom" : activeKey}
          onChange={(e) => {
            if (e.target.value === "custom") setCustom(true);
            else {
              setCustom(false);
              router.push(`/dues/statements?period=${e.target.value}`);
            }
          }}
        >
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label} ({o.hint})
            </option>
          ))}
          <option value="custom">Custom range…</option>
        </select>
      </div>
      {custom ? (
        <>
          <div>
            <label htmlFor="from" className="block text-[12px] font-medium text-ink">
              From
            </label>
            <input id="from" type="date" value={start} onChange={(e) => setStart(e.target.value)} className={`${control} mt-1`} />
          </div>
          <div>
            <label htmlFor="to" className="block text-[12px] font-medium text-ink">
              To
            </label>
            <input id="to" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={`${control} mt-1`} />
          </div>
          <button
            type="button"
            disabled={!valid}
            onClick={() => router.push(`/dues/statements?from=${start}&to=${end}`)}
            className="inline-flex min-h-[44px] items-center rounded-md bg-ink px-4 text-[13px] font-medium text-paper hover:bg-ink-mid disabled:opacity-50 sm:min-h-9"
          >
            Apply
          </button>
          {invalidCustom || (start !== "" && end !== "" && end < start) ? (
            <p role="alert" className="w-full text-[12px] text-bad-text">
              Use a start date and an end date on or after it.
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
