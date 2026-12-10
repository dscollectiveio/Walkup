"use client";

import { useState } from "react";
import { ContractorDraft } from "@/components/repairs/contractor-draft";

export interface DraftRow {
  id: string;
  /** "[Contractor] · [problem title]" */
  label: string;
  to: string[];
  subject: string;
  body: string;
}

/** Drafts saved earlier put a dash before the address; the generator now uses a comma. */
const tidySubject = (s: string) => s.replace(/\s+[—–]\s+/g, ", ");

const textLink =
  "inline-flex min-h-[44px] sm:min-h-[34px] shrink-0 items-center px-1 text-[13px] font-medium text-ink underline underline-offset-2 hover:text-ink-mid";

/**
 * "Emails waiting to be sent" (repairs-spec §10.1 item 4, §10.2 item 8):
 * one row per draft with an Open link that opens the foundation's DraftEmail
 * (edit, open in your email app, copy, mark as sent) with "Discard".
 */
export function DraftList({ drafts }: { drafts: DraftRow[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <ul className="divide-y divide-line">
      {drafts.map((d) => {
        const open = openId === d.id;
        return (
          <li key={d.id} className="py-1">
            <div className="flex min-h-[44px] items-center justify-between gap-3">
              <span className="min-w-0 text-[14px] text-ink">{d.label}</span>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`draft-${d.id}`}
                onClick={() => setOpenId(open ? null : d.id)}
                style={{ outline: open ? "none" : undefined }}
                className={textLink}
              >
                {open ? "Close" : "Open"}
              </button>
            </div>
            {open ? (
              <div id={`draft-${d.id}`} className="pb-4">
                <ContractorDraft messageId={d.id} to={d.to} subject={tidySubject(d.subject)} body={d.body} title={d.label} discardable compact />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
