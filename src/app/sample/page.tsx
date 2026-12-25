import Link from "next/link";
import { BareMarker } from "@/components/app-frame";
import { Lockup } from "@/components/mark";
import { Card, money } from "@/components/ui";
import { SAMPLE_BANK, SAMPLE_NAME, SAMPLE_REST, SAMPLE_UNITS, sampleTotals } from "@/lib/sample/building";

export const metadata = { title: "Sample building, made-up data | Walkup" };

const VIEWS = [
  { key: "money", label: "Money" },
  { key: "dues", label: "Who owes" },
  { key: "more", label: "Everything else" },
] as const;

/** A view-only look at Walkup with made-up data (1.022, 0.006). No database, no buttons that save. */
export default async function SamplePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const asked = (await searchParams).view;
  const view = VIEWS.find((v) => v.key === asked)?.key ?? "money";
  const t = sampleTotals();
  const late = SAMPLE_UNITS.filter((u) => u.charged > u.paid);

  return (
    <div className="min-h-screen bg-bone">
      <BareMarker />
      <header className="bg-[#1B2A41] px-5 py-3 sm:px-8">
        <Lockup onDark size={40} />
      </header>
      {/* Stays on screen on every view, so nobody takes these for real numbers. */}
      <div role="note" className="sticky top-0 z-10 border-b border-warning-line bg-warning-tint px-5 py-3 text-warning-text sm:px-8">
        <div className="mx-auto flex max-w-[880px] flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p className="text-[14px]">
            <strong className="font-bold">MOCK DATA.</strong> Every name and number on this page is made up.
          </p>
          <Link href="/onboarding" className="inline-flex min-h-[44px] items-center text-[14px] font-semibold underline underline-offset-4 hover:no-underline">
            Set up my building
          </Link>
        </div>
      </div>

      <main className="mx-auto max-w-[880px] space-y-6 px-5 py-8 sm:px-8">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-ink">{SAMPLE_NAME}</h1>
          <p className="mt-1 text-[14px] text-mute">June, 6 units. You can look, but nothing here can be changed.</p>
        </div>
        <nav aria-label="Sample building" className="flex flex-wrap gap-2">
          {VIEWS.map((v) => (
            <Link
              key={v.key}
              href={`/sample?view=${v.key}`}
              aria-current={v.key === view ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-[14px] font-semibold ${v.key === view ? "border-ink bg-ink text-paper" : "border-line-strong bg-paper text-ink hover:bg-fill"}`}
            >
              {v.label}
            </Link>
          ))}
        </nav>

        {view === "money" ? (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Figure label="In the bank" value={money(t.balance)} />
              <Figure label="Came in" value={money(t.moneyIn)} />
              <Figure label="Went out" value={money(t.moneyOut)} />
              <Figure label="Still owed" value={money(t.owed)} />
            </dl>
            <Card navy title="June, sorted for you" hint="In Walkup this comes straight from the bank.">
              <ul className="divide-y divide-line">
                {SAMPLE_BANK.map((l) => (
                  <li key={`${l.date}${l.what}`} className="flex items-baseline justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium text-ink">{l.what}</p>
                      <p className="text-[13px] text-mute">{l.date} · {l.category}</p>
                    </div>
                    <span className="figures shrink-0 text-[14px] text-ink">{l.amount > 0 ? `+${money(l.amount)}` : `−${money(-l.amount)}`}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        ) : view === "dues" ? (
          <Card navy title="June dues" hint={`${SAMPLE_UNITS.length - late.length} of ${SAMPLE_UNITS.length} paid. ${money(t.owed)} still owed.`}>
            <ul className="divide-y divide-line">
              {SAMPLE_UNITS.map((u) => (
                <li key={u.unit} className="flex items-baseline justify-between gap-4 py-3">
                  <div>
                    <p className="text-[14px] font-medium text-ink">{u.unit}</p>
                    <p className="text-[13px] text-mute">{u.owner}</p>
                  </div>
                  <span className={`text-[14px] font-medium ${u.late ? "text-bad-text" : "text-good-text"}`}>
                    {u.late ? `Owes ${money(u.charged - u.paid)}, ${u.late}` : `Paid ${money(u.paid)}`}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {SAMPLE_REST.map((r) => (
              <Card key={r.area} title={r.area}>
                <p className="text-[14px] text-ink">{r.line}</p>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-paper p-4">
      <dt className="text-[13px] text-mute">{label}</dt>
      <dd className="figures mt-1 text-[18px] font-bold text-ink sm:text-[20px]">{value}</dd>
    </div>
  );
}
