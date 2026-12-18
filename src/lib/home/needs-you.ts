/**
 * What needs a board member now, in the order to do it. Pure, so every rule is table-tested. A row is included only
 * when its real condition is true; nothing is invented. The Dashboard's "Start here" panel shows the first one big and
 * queues the rest under "Up next".
 */

export interface NeedsYouItem {
  key: "sort" | "dues" | "w9" | "dates" | "insurance";
  title: string;
  /** One supporting sentence, or null when there is nothing honest to add. */
  line: string | null;
  action: string;
  href: string;
}

export interface NeedsYouInput {
  /** Bank transactions still waiting for a category. */
  uncategorized: number;
  /** Books cash minus bank cash, in cents; null when no bank is connected or the books are not visible. */
  gapCents: number | null;
  unitsOverdue: number;
  overdueCents: number;
  /** Contractors in use with no W-9 on file (and not exempt). */
  w9Missing: number;
  /** Upkeep items past their date. */
  upkeepOverdue: number;
  /** Where "Review" goes: the Dates card on the page when it is shown, else the upkeep list. */
  datesHref: string;
  /** A policy is recorded but its owner summary has not been published. */
  insuranceSummaryUnpublished: boolean;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Whole-currency text with cents, e.g. $7,814.06. */
export function usd(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Math.abs(cents) / 100);
}

export function needsYou(i: NeedsYouInput): NeedsYouItem[] {
  const out: NeedsYouItem[] = [];
  if (i.uncategorized > 0) {
    const gap = i.gapCents;
    out.push({
      key: "sort",
      title: `Sort ${i.uncategorized} bank ${plural(i.uncategorized, "transaction", "transactions")}`,
      line:
        gap !== null && gap !== 0
          ? `Your records are ${usd(gap)} ${gap < 0 ? "behind" : "ahead of"} the bank until these are sorted.`
          : null,
      action: "Sort transactions",
      href: "/bank-feed?status=needs",
    });
  }
  if (i.unitsOverdue > 0) {
    out.push({
      key: "dues",
      title: `${i.unitsOverdue} ${plural(i.unitsOverdue, "unit owes", "units owe")} ${usd(i.overdueCents)}`,
      line: null,
      action: "Send reminders",
      href: "/dues#collections",
    });
  }
  if (i.w9Missing > 0) {
    out.push({
      key: "w9",
      title: `${i.w9Missing} contractor ${plural(i.w9Missing, "W-9", "W-9s")} missing`,
      line: null,
      action: "Request W-9s",
      href: "/repairs?view=contractors",
    });
  }
  if (i.upkeepOverdue > 0) {
    out.push({
      key: "dates",
      title: `${i.upkeepOverdue} upkeep ${plural(i.upkeepOverdue, "item", "items")} past ${plural(i.upkeepOverdue, "its", "their")} date`,
      line: null,
      action: "Review",
      href: i.datesHref,
    });
  }
  if (i.insuranceSummaryUnpublished) {
    out.push({
      key: "insurance",
      title: "Insurance summary for owners not published",
      line: null,
      action: "Open",
      href: "/insurance",
    });
  }
  return out;
}

/** The line under the greeting. */
export function needsYouSubline(n: number): string {
  if (n === 0) return "You’re all caught up.";
  if (n === 1) return "1 thing needs you.";
  return `${n} things need you. Here’s the one to do first.`;
}
