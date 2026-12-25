"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";

export type MyBuilding = { id: string; name: string };

/** The building's name in the header, for people with two or more. Each choice loads the app again for that building. */
export function BuildingSwitcher({ buildings, currentId, name }: { buildings: MyBuilding[]; currentId: string; name: string }) {
  return (
    <details className="group relative min-w-0">
      <summary
        aria-label={`${name}. Switch building`}
        className="flex min-h-11 min-w-0 cursor-pointer list-none items-center gap-1.5 rounded-md px-1 text-[15px] font-semibold text-paper hover:bg-ink-mid focus-visible:outline focus-visible:outline-2 focus-visible:outline-paper [&::-webkit-details-marker]:hidden"
      >
        <span className="truncate">{name}</span>
        <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute left-0 top-full z-30 mt-1 w-[min(20rem,calc(100vw-5.5rem))] rounded-xl border border-line bg-paper p-1.5 text-ink shadow-xl">
        <p className="px-3 py-1.5 text-[12px] text-mute">Your buildings</p>
        <ul>
          {buildings.map((b) => (
            <li key={b.id}>
              {b.id === currentId ? (
                <p aria-current="true" className="flex min-h-11 items-center gap-2 rounded-lg bg-fill px-3 text-[14px] font-semibold">
                  <span className="min-w-0 flex-1 truncate">{b.name}</span>
                  <Check size={16} strokeWidth={2} aria-hidden="true" />
                </p>
              ) : (
                <SwitchForm id={b.id}>
                  <button type="submit" className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-[14px] hover:bg-fill">
                    <span className="truncate">{b.name}</span>
                  </button>
                </SwitchForm>
              )}
            </li>
          ))}
        </ul>
        <Link href="/buildings/new" className="mt-1 flex min-h-11 items-center border-t border-line px-3 text-[13px] underline underline-offset-2">
          Set up another building
        </Link>
      </div>
    </details>
  );
}

function SwitchForm({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <form method="post" action="/api/building/switch">
      <input type="hidden" name="building" value={id} />
      {children}
    </form>
  );
}

/** Goes to a building someone just joined or set up. Sends itself; the button is there in case it can't. */
export function OpenBuilding({ id, setup = false }: { id: string; setup?: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.submit(), []);
  return (
    <form ref={form} method="post" action="/api/building/switch" className="mt-8">
      <input type="hidden" name="building" value={id} />
      {setup ? <input type="hidden" name="then" value="setup" /> : null}
      <p role="status" className="text-[14px] text-ink">Opening your building…</p>
      <button type="submit" className="mt-2 min-h-11 text-[13px] underline underline-offset-2">
        Open it now
      </button>
    </form>
  );
}

const MONEY_PATHS = ["/dues", "/delinquency", "/bank-feed", "/budget", "/financial-statements", "/setup/bank", "/setup/dues", "/owner/pay", "/tax", "/billing"];

/** On the money pages, for people with two or more buildings: which one a save goes to. */
export function SavingTo({ name }: { name: string }) {
  const pathname = usePathname();
  if (!MONEY_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return (
    <p className="mb-4 text-[13px] text-mute">
      Anything you save here goes to <strong className="font-semibold text-ink">{name}</strong>.
    </p>
  );
}
