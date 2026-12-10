"use client";

import { useState, useTransition } from "react";
import { Paperclip } from "lucide-react";
import { sendFinancialReport } from "./email-actions";
import type { ReportMode } from "./report";

export interface EmailVariant {
  mode: ReportMode;
  label: string;
  hint: string;
  subject: string;
  body: string;
  filename: string;
  /** The query string of this variant's PDF link: which period(s) and view. */
  pdfQuery: string;
}

const field = "w-full rounded-md border border-line-strong bg-paper px-2.5 py-2 text-[13px] text-ink";

/**
 * Pick the report, check who it goes to, read and edit the message, and send. The PDF of the same period is attached
 * automatically; the board member sees its name but never has to find or attach it.
 */
export function EmailReportForm({ variants, defaultTo }: { variants: EmailVariant[]; defaultTo: string }) {
  const [mode, setMode] = useState<ReportMode>(variants[0].mode);
  const variant = variants.find((v) => v.mode === mode) ?? variants[0];
  // Edits are kept per report, so switching between them does not lose what was typed.
  const [edits, setEdits] = useState<Partial<Record<ReportMode, { subject: string; body: string }>>>({});
  const subject = edits[mode]?.subject ?? variant.subject;
  const body = edits[mode]?.body ?? variant.body;
  const [to, setTo] = useState(defaultTo);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const edit = (patch: Partial<{ subject: string; body: string }>) => setEdits((e) => ({ ...e, [mode]: { subject, body, ...patch } }));

  const send = () =>
    start(async () => {
      setError(null);
      setDone(null);
      const r = await sendFinancialReport({ pdfQuery: variant.pdfQuery, to, subject, message: body });
      if ("error" in r) setError(r.error);
      else setDone(`Sent to ${r.sentTo.join(", ")} with ${r.filename} attached.`);
    });

  return (
    <div className="space-y-3 p-3 text-[13px]">
      <fieldset className="space-y-1">
        <legend className="sr-only">Which report</legend>
        {variants.map((v) => (
          <label key={v.mode} className="flex min-h-[44px] cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-fill sm:min-h-0">
            <input type="radio" name="report-mode" checked={mode === v.mode} onChange={() => setMode(v.mode)} className="mt-1" />
            <span>
              <span className="block text-ink">{v.label}</span>
              <span className="block text-[12px] text-mute sm:text-[11px]">{v.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <label className="block">
        <span className="mb-1 block text-[12px] font-medium text-mute">To (separate several with commas)</span>
        <input type="text" inputMode="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} className={field} />
      </label>
      <label className="block">
        <span className="mb-1 block text-[12px] font-medium text-mute">Subject</span>
        <input type="text" value={subject} onChange={(e) => edit({ subject: e.target.value })} className={field} />
      </label>
      <label className="block">
        <span className="mb-1 block text-[12px] font-medium text-mute">Message</span>
        <textarea value={body} onChange={(e) => edit({ body: e.target.value })} rows={10} className={`${field} font-mono text-[12px] leading-snug`} />
      </label>

      <p className="flex items-start gap-1.5 text-mute">
        <Paperclip size={14} strokeWidth={1.8} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span className="break-words">
          <span className="font-medium text-ink">{variant.filename}</span> is attached automatically.
        </span>
      </p>

      {error ? (
        <p role="alert" className="text-bad-text">
          {error}
        </p>
      ) : null}
      {done ? (
        <p role="status" className="text-good-text">
          {done}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={send}
          disabled={pending}
          className="inline-flex h-11 items-center rounded-md bg-ink px-4 text-[13px] font-medium text-paper hover:bg-ink-mid disabled:opacity-50 sm:h-9"
        >
          {pending ? "Sending…" : "Send with PDF"}
        </button>
        <span className="text-[12px] text-mute sm:text-[11px]">Replies come to you.</span>
      </div>
    </div>
  );
}
