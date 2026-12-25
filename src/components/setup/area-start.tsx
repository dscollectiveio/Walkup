import Link from "next/link";

export const AREA_START_BUTTON =
  "inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-md bg-brass px-5 text-[14px] font-bold text-on-brass hover:brightness-105 sm:w-auto";

/**
 * The first thing on an area's page while it is empty: what setting it up gets you, and one button. It goes away on its
 * own as soon as the area has something in it.
 */
export function AreaStart({ title, line, action, children }: { title: string; line: string; action?: { label: string; href: string }; children?: React.ReactNode }) {
  return (
    <section className="band flex flex-col items-start gap-4 rounded-xl border border-ink bg-ink p-5 text-paper sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="min-w-0">
        <h2 className="text-[18px] font-bold">{title}</h2>
        <p className="mt-1 max-w-xl text-[14px] leading-snug text-ondark-mute">{line}</p>
      </div>
      {action ? (
        <Link
          href={action.href}
          className={AREA_START_BUTTON}
        >
          {action.label}
        </Link>
      ) : null}
      {children}
    </section>
  );
}
