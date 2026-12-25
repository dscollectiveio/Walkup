"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { staysOpen } from "@/lib/billing/read-only-paths";

/**
 * Shown on every page to the people who work for a read-only building (migration 0120, DECISIONS #70). The database does
 * the blocking; this says so up front, and stops a form before someone fills it in for nothing. Filters, downloads and the
 * pages a read-only building still needs (plan, people and access, emergency info, an owner's own pages) keep working.
 */
export function ReadOnlyBanner({ canChoosePlan, refusedAt }: { canChoosePlan: boolean; refusedAt: string | null }) {
  const pathname = usePathname();
  const open = staysOpen(pathname);
  const [stopped, setStopped] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);

  // The server refused something on this page (a button that isn't a form, say).
  const [seen, setSeen] = useState<string | null>(null);
  if (refusedAt && refusedAt !== seen) {
    setSeen(refusedAt);
    setStopped(pathname);
  }
  useEffect(() => {
    if (seen) box.current?.scrollIntoView({ block: "center" });
  }, [seen]);

  useEffect(() => {
    if (open) return;
    document.documentElement.dataset.readOnly = "true";
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if (!form.closest("main") || form.method === "get" && form.hasAttribute("method")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setStopped(pathname);
      box.current?.scrollIntoView({ block: "center" });
    };
    document.addEventListener("submit", onSubmit, true);
    return () => {
      delete document.documentElement.dataset.readOnly;
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [open, pathname]);

  return (
    <section ref={box} aria-label="Read-only mode" className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-bad-line bg-bad-tint px-5 py-3 text-bad-text">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-[14px] font-semibold">Your building is read-only because its trial or plan ended.</p>
        <p className="mt-0.5 text-[13px]">
          You can still view and download everything, and owners can still pay dues.{canChoosePlan ? "" : " Ask a board admin to choose a plan."}
        </p>
        <p role="status" className="text-[13px] font-semibold">{stopped === pathname ? "Nothing was saved. Choose a plan to make changes." : null}</p>
      </div>
      {canChoosePlan ? (
        <Link href="/account?tab=billing" className="inline-flex min-h-11 items-center rounded-lg bg-ink px-4 text-[14px] font-semibold text-white">
          Choose a plan
        </Link>
      ) : null}
    </section>
  );
}
