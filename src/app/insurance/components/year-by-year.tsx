import Link from "next/link";
import { coverageShort } from "@/lib/insurance/coverage";
import { formatMoney, shortDay } from "@/lib/insurance/format";

/** insurance_year_over_year with every money and percent column selected as text (§9.2). */
export const YEAR_SELECT =
  "policy_id, coverage, carrier_name, effective_from, effective_to, annual_premium::text, previous_premium::text, change_amount::text, change_percent::text, previous_carrier, quotes_obtained";

export interface YearRow {
  policy_id: string;
  coverage: string;
  carrier_name: string;
  effective_from: string | null;
  effective_to: string;
  annual_premium: string | null;
  previous_premium: string | null;
  change_amount: string | null;
  change_percent: string | null;
  previous_carrier: string | null;
  quotes_obtained: number;
}

/** The label under Change when there is no earlier premium: "first year", or where a split-off policy came from. */
function firstLabel(row: YearRow, splitIds: ReadonlySet<string> | undefined): string {
  return splitIds?.has(row.policy_id) ? "split from the property policy" : "first year";
}

function Change({ row, splitIds }: { row: YearRow; splitIds?: ReadonlySet<string> }) {
  if (row.change_percent === null) return <span className="text-mute-soft">{firstLabel(row, splitIds)}</span>;
  const pct = row.change_percent.replace(/\.0$/, "");
  const down = pct.startsWith("-");
  const up = !down && pct !== "0";
  const amount = row.change_amount ? formatMoney(row.change_amount.replace(/^-/, "")) : null;
  return (
    <span className={up ? "text-warning-text" : down ? "text-good-text" : "text-mute"}>
      {amount ? `${down ? "-" : "+"}${amount}` : `${up ? "+" : ""}${pct}%`}
      {amount ? (
        <span className="ml-1 text-[12px] text-mute-soft">
          ({up ? "+" : ""}
          {pct}%)
        </span>
      ) : null}
    </span>
  );
}

function Quotes({ n }: { n: number }) {
  return n === 0 ? <span className="text-[12px] text-warning-text">none</span> : <span className="figures text-mute">{n}</span>;
}

const gridWith = "grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 sm:grid-cols-[7.5rem_minmax(0,1fr)_minmax(0,1.4fr)_6.5rem_8rem_6rem] sm:items-baseline";
const gridWithout = "grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 sm:grid-cols-[7.5rem_minmax(0,1.4fr)_6.5rem_8rem_6rem] sm:items-baseline";

/**
 * The year-by-year table (§9.2): each term, what it cost, what it changed by, and whether quotes were
 * gathered before it. One list of rows, set as a grid from sm up and as stacked lines on a phone, so
 * nothing is printed twice and nothing scrolls sideways.
 */
export function YearByYear({
  rows,
  splitIds,
  unstatedIds,
  showCoverage = true,
}: {
  rows: YearRow[];
  /** Policies that were split off a property policy that already carried liability. */
  splitIds?: ReadonlySet<string>;
  /** Policies whose kind nobody has said yet. */
  unstatedIds?: ReadonlySet<string>;
  /** False on one policy's own page, where every row is the same coverage. */
  showCoverage?: boolean;
  /** Not used any more; kept so older callers still compile. */
  todayIso?: string;
}) {
  const grid = showCoverage ? gridWith : gridWithout;
  return (
    <div className="text-[13px]">
      <div className={`${grid} border-b border-line pb-2 text-mute max-sm:hidden`} role="row">
        <span className="font-medium">From</span>
        {showCoverage ? <span className="font-medium">Coverage</span> : null}
        <span className="font-medium">Insurer</span>
        <span className="text-right font-medium">Premium</span>
        <span className="text-right font-medium">Change</span>
        <span className="text-right font-medium">Quotes compared</span>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((h) => (
          <li key={h.policy_id} className={`${grid} py-3`}>
            <span className="figures order-2 text-[12px] text-mute sm:order-none sm:text-[13px] sm:text-ink">{h.effective_from ? shortDay(h.effective_from) : "Not added yet"}</span>
            {showCoverage ? (
              <Link
                href={`/insurance/policies/${h.policy_id}`}
                className="order-1 min-w-0 font-medium text-ink underline-offset-2 hover:underline sm:order-none sm:font-normal"
              >
                {unstatedIds?.has(h.policy_id) ? "Kind not added yet" : coverageShort(h.coverage)}
              </Link>
            ) : (
              <span className="order-1 sm:hidden" />
            )}
            <span className="order-3 col-span-2 min-w-0 text-ink sm:order-none sm:col-span-1">
              {h.carrier_name}
              {h.previous_carrier && h.previous_carrier !== h.carrier_name ? (
                <span className="ml-2 text-[12px] text-mute-soft">switched from {h.previous_carrier}</span>
              ) : null}
            </span>
            <span className="figures order-4 text-ink sm:order-none sm:text-right">{formatMoney(h.annual_premium) ?? "Not added yet"}</span>
            <span className="figures order-5 sm:order-none sm:text-right">
              <Change row={h} splitIds={splitIds} />
            </span>
            <span className="order-6 col-span-2 text-[12px] text-mute sm:order-none sm:col-span-1 sm:text-right sm:text-[13px]">
              <span className="sm:hidden">Quotes compared: </span>
              <Quotes n={h.quotes_obtained} />
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[12px] text-mute">Quotes compared: the quotes you looked at before that renewal.</p>
    </div>
  );
}
