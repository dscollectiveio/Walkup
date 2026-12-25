import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BareMarker } from "@/components/app-frame";
import { Lockup } from "@/components/mark";

/** Shared by every setup wizard, so each area feels the same. */
export const wizardInput =
  "mt-1.5 w-full rounded-lg border border-line-strong bg-paper px-3.5 py-2.5 text-[16px] text-ink placeholder:text-mute-soft focus:border-ink focus:outline-none focus:ring-2 focus:ring-brass/40";
export const wizardLabel = "block text-[13px] font-semibold text-ink";
export const wizardButton =
  "inline-flex min-h-[48px] w-full items-center justify-center rounded-lg bg-ink px-4 text-[15px] font-semibold text-paper transition-colors hover:bg-ink-mid focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass disabled:opacity-60";
export const wizardLink =
  "inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-ink underline underline-offset-4 hover:no-underline";
export const wizardError = "rounded-lg border border-bad-line bg-bad-tint px-3.5 py-2.5 text-[13px] text-bad-text";

/**
 * The frame around one wizard screen: which area, how far along, one question, and the way back or out. A screen saves
 * itself before moving on, so leaving never loses more than the screen being typed. Screens live at their own address, and
 * the area's page decides from saved data which one to open.
 */
export function WizardFrame({
  area,
  step,
  total,
  title,
  hint,
  backHref,
  skipHref,
  exitHref = "/",
  children,
}: {
  area: string;
  /** 1-based; leave out on the closing screen. */
  step?: number;
  total: number;
  title: string;
  hint?: React.ReactNode;
  backHref?: string;
  /** Only where the area can work without the answer. */
  skipHref?: string;
  /** Null before a building exists: there is nowhere to go yet. */
  exitHref?: string | null;
  children: React.ReactNode;
}) {
  const done = step === undefined;
  return (
    <div className="flex min-h-screen flex-col bg-bone">
      <BareMarker />
      <header className="flex min-h-[68px] items-center justify-between gap-4 bg-[#1B2A41] px-5 py-3 sm:px-8">
        <Lockup onDark size={40} />
        {exitHref && !done ? (
          <Link href={exitHref} className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-white underline-offset-4 hover:underline">
            Finish later
          </Link>
        ) : null}
      </header>
      <main className="mx-auto w-full max-w-[520px] flex-1 px-5 py-8 sm:py-14">
        <div className="mb-5">
          <p className="text-[13px] font-semibold text-ink">
            {area} setup <span className="font-normal text-mute">· {done ? "Done" : `Step ${step} of ${total}`}</span>
          </p>
          <div className="mt-2 flex gap-2" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className={`h-1.5 flex-1 rounded-full ${done || i < step ? "bg-brass" : "bg-line"}`} />
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-paper p-6 sm:p-9">
          <h1 className="text-[24px] font-bold leading-tight tracking-tight text-ink">{title}</h1>
          {hint ? <div className="mt-2 text-[15px] leading-relaxed text-mute">{hint}</div> : null}
          <div className="mt-6">{children}</div>
        </div>
        {backHref || skipHref ? (
          <nav aria-label="Setup steps" className="mt-3 flex items-center justify-between">
            {backHref ? (
              <Link href={backHref} className={wizardLink}>
                <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />
                Back
              </Link>
            ) : (
              <span />
            )}
            {skipHref ? (
              <Link href={skipHref} className={wizardLink}>
                Skip for now
              </Link>
            ) : null}
          </nav>
        ) : null}
      </main>
    </div>
  );
}

/** The closing screen's short list of what can wait. None of it counts as unfinished. */
export function AddMoreDetails({ items }: { items: { label: string; href: string }[] }) {
  return (
    <div className="mt-6 border-t border-line pt-5">
      <p className="text-[13px] font-semibold text-ink">Add more details, whenever you like</p>
      <ul className="mt-1">
        {items.map((i) => (
          <li key={i.label}>
            <Link href={i.href} className="inline-flex min-h-[44px] items-center text-[14px] text-ink underline underline-offset-4 hover:no-underline">
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
