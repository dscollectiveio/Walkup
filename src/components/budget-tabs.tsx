import Link from "next/link";

const PILL_ACTIVE =
  "inline-flex min-h-[44px] items-center rounded-full bg-ink px-3 py-1 sm:min-h-0 text-[12px] font-medium text-paper";
const PILL =
  "inline-flex min-h-[44px] items-center rounded-full border border-line-strong px-3 py-1 sm:min-h-0 text-[12px] text-ink hover:bg-fill";

/** Flip to true to bring the Bills pill (and with it the Budget pill) back. With it off, the page shows no tabs at all. */
const BILLS_TAB_ON = false;

/** The pages under Budget & Spending, as pill tabs. Bills is hidden for now, so there is nothing to switch between. */
export function BudgetTabs({ current, showBills }: { current: "budget" | "bills"; showBills: boolean }) {
  if (!BILLS_TAB_ON || !showBills) return null;
  return (
    <nav aria-label="Budget and spending pages" className="mt-3 flex flex-wrap gap-2">
      <Link href="/budget" aria-current={current === "budget" ? "page" : undefined} className={current === "budget" ? PILL_ACTIVE : PILL}>
        Budget
      </Link>
      <Link href="/budget?tab=bills" aria-current={current === "bills" ? "page" : undefined} className={current === "bills" ? PILL_ACTIVE : PILL}>
        Bills
      </Link>
    </nav>
  );
}
