import Link from "next/link";
import { KIND_LABEL, templateUrl, type ImportKind } from "@/lib/import/kinds";
import { BTN_PRIMARY, BTN_SECONDARY } from "./ui";

const CARDS: { title: string; sentence: string; kinds: { kind: ImportKind; label: string }[] }[] = [
  {
    title: "Units and owners",
    sentence: "Each unit, who owns it, how to reach them, their share and their dues. Start here.",
    kinds: [{ kind: "units_owners", label: "Upload your file" }],
  },
  {
    title: "Contractors",
    sentence: "The people you hire. Tax ID numbers are never imported.",
    kinds: [{ kind: "contractors", label: "Upload your file" }],
  },
  {
    title: "What each unit owed",
    sentence: "Unpaid dues from before your Walkup books begin.",
    kinds: [{ kind: "opening_units", label: "Upload your file" }],
  },
  {
    title: "Past transactions",
    sentence: "Last year's deposits and payments, so reports and the tax forms have history.",
    kinds: [{ kind: "transactions", label: "Upload your file" }],
  },
];

const ADVANCED: (typeof CARDS)[number] = {
  title: "Opening balances for every account",
  sentence: "A full list of what the building had and owed, usually from an accountant. Most buildings only need to confirm the starting balance on the Bank page.",
  kinds: [{ kind: "opening_accounts", label: "Upload your file" }],
};

export function StartCards() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">{CARDS.map((card) => <StartCard key={card.title} card={card} />)}</div>
      <details>
        <summary className="flex min-h-[44px] cursor-pointer items-center text-[13px] font-medium text-ink">Advanced</summary>
        <div className="mt-2 grid gap-4 md:grid-cols-2">
          <StartCard card={ADVANCED} />
        </div>
      </details>
    </div>
  );
}

function StartCard({ card }: { card: (typeof CARDS)[number] }) {
  return (
        <section className="flex flex-col rounded-xl border border-line bg-paper p-5">
          <h2 className="text-[15px] font-bold text-ink">{card.title}</h2>
          <p className="mt-1 flex-1 text-[13px] leading-relaxed text-mute">{card.sentence}</p>
          <div className="mt-4 space-y-3">
            {card.kinds.map(({ kind, label }) => (
              <div key={kind} className="space-y-2">
                {card.kinds.length > 1 ? <p className="text-[12px] font-medium text-ink">{KIND_LABEL[kind]}</p> : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/building/import/new?kind=${kind}`} className={BTN_PRIMARY}>
                    {label}
                  </Link>
                  <span className="text-[12px] text-mute">Download template:</span>
                  <a href={templateUrl(kind, "csv")} className={`${BTN_SECONDARY} !min-h-[36px] max-sm:!min-h-[44px] !px-3`} download>
                    CSV
                  </a>
                  <a href={templateUrl(kind, "xlsx")} className={`${BTN_SECONDARY} !min-h-[36px] max-sm:!min-h-[44px] !px-3`} download>
                    Excel
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
  );
}
