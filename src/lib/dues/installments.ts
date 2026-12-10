import type { DuesFrequency } from "./period";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m0: number, d: number) => `${y}-${pad(m0 + 1)}-${pad(d)}`;

/**
 * Every installment a plan has so far: each period start from the plan's first whole period
 * through the period that today falls in, ending at endsOn. Oldest first.
 * A plan that starts mid-month begins with the next period (same rule as currentPeriodStart).
 */
export function periodStartsThrough(
  frequency: DuesFrequency,
  startsOn: string,
  endsOn: string | null,
  todayIso: string,
): string[] {
  if (frequency === "one_time") return startsOn <= todayIso && (!endsOn || startsOn <= endsOn) ? [startsOn] : [];
  const step = frequency === "monthly" ? 1 : frequency === "quarterly" ? 3 : 12;
  const sy = Number(startsOn.slice(0, 4));
  const sm = Number(startsOn.slice(5, 7)) - 1;
  // Snap down to the period's first day, then skip it if the plan starts after that day.
  let m0 = frequency === "annual" ? 0 : Math.floor(sm / step) * step;
  let y = sy;
  const first = ymd(y, m0, 1);
  if (first < startsOn) {
    m0 += step;
    y += Math.floor(m0 / 12);
    m0 %= 12;
  }
  const out: string[] = [];
  for (let guard = 0; guard < 1200; guard++) {
    const start = ymd(y, m0, 1);
    if (start > todayIso || (endsOn && start > endsOn)) break;
    out.push(start);
    m0 += step;
    y += Math.floor(m0 / 12);
    m0 %= 12;
  }
  return out;
}

/** The date an installment is due: the association's due day in the period's first month. One-time charges keep their own date. */
export function dueOnFor(frequency: DuesFrequency, periodStart: string, dueDay: number): string {
  if (frequency === "one_time") return periodStart;
  const day = Math.min(28, Math.max(1, Math.round(dueDay) || 1));
  return `${periodStart.slice(0, 8)}${pad(day)}`;
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** The owner-facing sentence, from the same number everything else uses. */
export function dueDaySentence(dueDay: number): string {
  const d = ordinal(dueDay);
  return `Dues are due on the ${d}. Monthly dues are due the ${d} of every month; quarterly dues the ${d} of January, April, July and October; annual dues the ${d} of January.`;
}

/**
 * The next plan installment that falls due on or after today and has no charge yet (an installment that is
 * already charged is counted from its charge instead). Null for a one-time plan already behind us or an ended plan.
 */
export function upcomingInstallment(
  frequency: DuesFrequency,
  startsOn: string,
  endsOn: string | null,
  todayIso: string,
  dueDay: number,
  chargedStarts: ReadonlySet<string>,
): { periodStart: string; dueOn: string } | null {
  const horizon = `${Number(todayIso.slice(0, 4)) + 2}${todayIso.slice(4)}`;
  const next = periodStartsThrough(frequency, startsOn, endsOn, horizon)
    .filter((ps) => !chargedStarts.has(ps))
    .map((ps) => ({ periodStart: ps, dueOn: dueOnFor(frequency, ps, dueDay) }))
    .filter((x) => x.dueOn >= todayIso)
    .sort((a, b) => (a.dueOn < b.dueOn ? -1 : 1));
  return next[0] ?? null;
}

/** The date of the next uncharged installment; see upcomingInstallment. */
export function upcomingDueOn(
  frequency: DuesFrequency,
  startsOn: string,
  endsOn: string | null,
  todayIso: string,
  dueDay: number,
  chargedStarts: ReadonlySet<string>,
): string | null {
  return upcomingInstallment(frequency, startsOn, endsOn, todayIso, dueDay, chargedStarts)?.dueOn ?? null;
}

/**
 * Installments that are due and not yet charged: the period has begun and its due date is today or earlier.
 * Nothing is ever charged before its due date.
 */
export function installmentsDueNow(
  frequency: DuesFrequency,
  startsOn: string,
  endsOn: string | null,
  todayIso: string,
  dueDay: number,
  chargedStarts: ReadonlySet<string>,
): string[] {
  return periodStartsThrough(frequency, startsOn, endsOn, todayIso).filter(
    (ps) => !chargedStarts.has(ps) && dueOnFor(frequency, ps, dueDay) <= todayIso,
  );
}
