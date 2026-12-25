"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { dismissSetupGuide, restoreSetupGuide } from "@/app/home-actions";
import type { AreaKey, AreaStatus, SetupArea } from "@/lib/setup/areas";

const STATUS: Record<AreaStatus, string> = { not_started: "Not started", in_progress: "In progress", done: "Done" };
const quiet = "inline-flex min-h-[44px] items-center text-[13px] font-semibold text-mute underline underline-offset-4 hover:text-ink disabled:opacity-50";

/**
 * Setup on Home: one card per area, in any order, with the next one
 * larger. Finished areas shrink to one line, so setup gives way to the everyday jobs as it gets done. */
export function AreaCards({
  areas,
  suggested,
  hidden,
  canHide,
  ownersMissing,
}: {
  areas: SetupArea[];
  suggested: AreaKey | null;
  hidden: boolean;
  canHide: boolean;
  /** Units with no owner yet, once dues are set up; 0 before that. A suggestion, never unfinished setup. */
  ownersMissing: number;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toggle = () =>
    start(async () => {
      setError(null);
      const r = await (hidden ? restoreSetupGuide() : dismissSetupGuide());
      if (r.error) setError(r.error);
    });

  const button = canHide ? (
    <button type="button" onClick={toggle} disabled={pending} className={quiet}>
      {hidden ? "Show setup" : "Hide setup"}
    </button>
  ) : null;
  const problem = error ? <p role="alert" className="text-[13px] text-bad-text">{error}</p> : null;

  const open = areas.filter((a) => a.status !== "done");
  const done = areas.filter((a) => a.status === "done");

  if (hidden) return button ? <div className="flex items-center justify-end gap-3">{problem}{button}</div> : null;

  return (
    <section aria-labelledby="setup-heading">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="setup-heading" className="text-[18px] font-bold text-ink">Set up one piece at a time</h2>
        {button}
      </div>
      {problem}
      <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {open.map((a) => {
          const next = a.key === suggested;
          return (
            <li
              key={a.key}
              className={`flex flex-col rounded-xl border p-5 ${next ? "band border-ink bg-ink text-paper sm:col-span-2" : "border-line bg-paper text-ink"}`}
            >
              <p className={`flex items-center gap-1.5 text-[12px] font-semibold ${next ? "text-brass" : "text-mute"}`}>
                {next ? (a.status === "in_progress" ? "Next · In progress" : "Next") : STATUS[a.status]}
              </p>
              <h3 className={`mt-1 font-bold ${next ? "text-[22px]" : "text-[16px]"}`}>{a.title}</h3>
              <p className={`mt-1 text-[14px] leading-snug ${next ? "text-ondark-mute" : "text-mute"}`}>{a.line}</p>
              <div className="mt-auto pt-3">
                {a.needs ? (
                  <Link href={a.needs.href} className="inline-flex min-h-[44px] items-center text-[14px] font-semibold underline underline-offset-4 hover:no-underline">
                    {a.needs.text}
                  </Link>
                ) : (
                  <Link
                    href={a.href}
                    aria-label={`${a.action}: ${a.title}`}
                    className={
                      next
                        ? "inline-flex min-h-[44px] items-center justify-center rounded-md bg-brass px-5 text-[14px] font-bold text-on-brass hover:brightness-105"
                        : "inline-flex min-h-[44px] items-center text-[14px] font-semibold underline underline-offset-4 hover:no-underline"
                    }
                  >
                    {a.action}
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {done.length > 0 ? (
        <ul aria-label="Finished" className="mt-3 flex flex-wrap items-center gap-x-5">
          {done.map((a) => (
            <li key={a.key}>
              <Link href={a.href} title={a.line} className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] text-ink underline-offset-4 hover:underline">
                <Check size={15} strokeWidth={2.4} className="text-good-text" aria-hidden="true" />
                {a.title}
                <span className="text-[13px] text-mute">done</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {ownersMissing > 0 ? (
        <p className="mt-1 text-[14px] text-mute">
          Next, if you like:{" "}
          <Link href="/setup/owners" className="inline-flex min-h-[44px] items-center font-semibold text-ink underline underline-offset-4 hover:no-underline">
            add owner names
          </Link>{" "}
          ({ownersMissing} {ownersMissing === 1 ? "unit has" : "units have"} none)
        </p>
      ) : null}
    </section>
  );
}
