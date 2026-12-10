import Link from "next/link";

/**
 * The tab strip (§3.2). Each tab is its own URL, so this is a nav of links
 * with aria-current, not an ARIA tablist. On a phone it scrolls sideways in
 * its own strip; the page never does.
 */

export type InsuranceView = "overview" | "market";

export const INSURANCE_VIEWS: InsuranceView[] = ["overview", "market"];

/**
 * `?view=` to a tab. Two tabs: Your coverage (the overview) and Get quotes (the old Marketplace).
 * The old `quotes` key (Quotes & emails) lands on Get quotes, where that content now lives; `policy`,
 * `policies` and `check` land on Your coverage.
 */
export function viewFor(raw: string | undefined): InsuranceView {
  if (raw === "market" || raw === "quotes") return "market";
  return "overview";
}

const TABS: { key: InsuranceView; label: string }[] = [
  { key: "overview", label: "Your coverage" },
  { key: "market", label: "Get quotes" },
];

export function InsuranceTabs({ active, sent }: { active: InsuranceView; /** Quote requests sent and waiting on a reply. */ sent: number }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <nav aria-label="Insurance sections" className="inline-flex rounded-full border border-line bg-paper p-0.5">
        {TABS.map((t) => {
          const current = active === t.key;
          return (
            <Link
              key={t.key}
              href={t.key === "overview" ? "/insurance" : "/insurance?view=market"}
              aria-current={current ? "page" : undefined}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-medium ${
                current ? "bg-ink text-paper" : "text-mute hover:text-ink"
              }`}
            >
              {t.label}
              {t.key === "market" && sent > 0 ? <span className="figures font-normal">· {sent} sent</span> : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
