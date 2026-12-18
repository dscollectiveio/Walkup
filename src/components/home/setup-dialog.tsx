"use client";

import { useRef } from "react";
import { X } from "lucide-react";

/**
 * "Continue setup": opens the full setup guide (the same panel the Dashboard used to carry inline) in a dialog, so the
 * page stays about the first job. The guide is passed in as children and keeps working as it did.
 */
export function SetupDialog({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        className="inline-flex min-h-[44px] items-center font-bold underline underline-offset-2 hover:no-underline"
      >
        Continue setup
      </button>
      <dialog
        ref={ref}
        aria-label="Set up your building"
        onClick={(e) => {
          if (e.target === ref.current) ref.current?.close();
        }}
        className="m-auto h-[min(46rem,calc(100dvh-2rem))] w-[min(44rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-line bg-paper p-0 text-ink shadow-xl backdrop:bg-ink-deep/40 open:flex"
      >
        <div className="band flex shrink-0 justify-end border-b border-paper/20 bg-ink px-2">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-[13px] font-medium text-paper hover:bg-ink-mid"
          >
            <X size={15} strokeWidth={1.6} aria-hidden="true" />
            Close
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </dialog>
    </>
  );
}
