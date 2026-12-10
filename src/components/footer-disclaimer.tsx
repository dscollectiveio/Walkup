"use client";

import { usePathname } from "next/navigation";

/** The site-wide footer sentence. The Insurance page carries its own disclaimer, so it shows only one. */
export function FooterDisclaimer() {
  if (usePathname() === "/insurance") return null;
  return (
    <p className="max-w-3xl">
      Walkup isn&rsquo;t an accountant or lawyer. Have one review these
      before you rely on them for filings.
    </p>
  );
}
