"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";

const LINKS = [
  ["#features", "Features"],
  ["#pricing", "Pricing"],
  ["#faq", "FAQ"],
] as const;

/** Small-screen menu for the landing header, so phone visitors can jump to Features, Pricing and FAQ. */
export function MobileMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative md:hidden">
      <button
        type="button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-white hover:bg-white/10"
      >
        {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
      </button>
      {open ? (
        <ul className="absolute right-0 top-full z-50 mt-2 w-44 rounded-lg border border-white/20 bg-[#1B2A41] p-1 shadow-lg">
          {LINKS.map(([href, label]) => (
            <li key={href}>
              <a
                href={href}
                onClick={() => setOpen(false)}
                className="flex min-h-[44px] items-center rounded-md px-3 text-[15px] text-white/90 hover:bg-white/10"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
