import { ChevronDown, FileSpreadsheet, FileText } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { sendConfig } from "@/lib/email-outbox/config";
import { emailDraft, emailHref, emailSubject, reportFilename, type Report } from "./report";
import { EmailReportForm, type EmailVariant } from "./email-report-form";

const MENU_ITEM = "flex min-h-[44px] items-center gap-2.5 rounded-md px-3 py-2 text-ink hover:bg-fill";

/** One "Download" button that opens a short menu: PDF and Excel (Excel alone when there is nothing posted to put in a PDF). */
export function DownloadMenu({ pdfHref, excelHref }: { pdfHref?: string; excelHref: string }) {
  return (
    <details className="sm:relative">
      <summary className="inline-flex h-11 cursor-pointer list-none items-center gap-1.5 rounded-md bg-ink px-4 text-[13px] font-medium text-paper hover:bg-ink-mid sm:h-9 [&::-webkit-details-marker]:hidden">
        Download
        <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
      </summary>
      <div className="absolute inset-x-0 z-10 mt-1 min-w-[12rem] rounded-lg border border-line bg-paper p-1 text-[13px] shadow-lg sm:inset-x-auto sm:right-0 sm:w-48">
        {pdfHref ? (
          <a href={pdfHref} download className={MENU_ITEM}>
            <FileText size={16} strokeWidth={1.8} aria-hidden="true" className="text-bad-text" />
            PDF
          </a>
        ) : null}
        <a href={excelHref} download className={MENU_ITEM}>
          <FileSpreadsheet size={16} strokeWidth={1.8} aria-hidden="true" className="text-good-text" />
          Excel
        </a>
      </div>
    </details>
  );
}

/** The PDF link's query with the view set for one report: the full P&L is the default view, expenses-only is `view=expenses`. */
function pdfQueryFor(pdfHref: string, mode: "full" | "expenses"): string {
  const params = new URLSearchParams(pdfHref.split("?")[1] ?? "");
  if (mode === "expenses") params.set("view", "expenses");
  else params.delete("view");
  return params.toString();
}

/**
 * "Email report" then "Download" (PDF or Excel). Both work for one period or several. A board member can send the
 * report from Walkup with the period's PDF attached; anyone else, or an account that can't send, gets a draft for their
 * own mail app instead (which cannot carry the PDF).
 */
export async function ReportActions({ report, pdfHref, excelHref }: { report: Report; pdfHref: string; excelHref: string }) {
  const item = "block min-h-[44px] rounded-md px-3 py-2 text-ink hover:bg-fill";
  const config = sendConfig();

  let canSend = false;
  let defaultTo = "";
  if (config.ok) {
    const supabase = await createClient();
    const { data: associations } = await supabase.from("associations").select("id, accountant_person_id").limit(1);
    const association = associations?.[0];
    if (association) {
      const { data: isBoard } = await supabase.rpc("is_board", { assoc: association.id });
      canSend = isBoard === true;
      if (canSend && association.accountant_person_id) {
        const { data: person } = await supabase.from("persons").select("email").eq("id", association.accountant_person_id).limit(1);
        defaultTo = (person?.[0]?.email as string | null) ?? "";
      }
    }
  }

  const variants: EmailVariant[] = (
    [
      { mode: "full", label: "Full P&L", hint: "Income, expenses and net income" },
      { mode: "expenses", label: "Expenses only", hint: "Just the expense lines and total" },
    ] as const
  ).map((v) => ({
    ...v,
    subject: emailSubject(report, v.mode),
    body: emailDraft(report, v.mode, { attached: true }),
    filename: reportFilename(report, v.mode),
    pdfQuery: pdfQueryFor(pdfHref, v.mode),
  }));

  return (
    <div className="relative flex flex-wrap items-center gap-2">
      <details className="sm:relative">
        <summary className="inline-flex h-11 cursor-pointer sm:h-9 list-none items-center rounded-md border border-line-strong bg-paper px-3 text-[13px] font-medium text-ink transition-colors hover:bg-fill [&::-webkit-details-marker]:hidden">
          Email report
        </summary>
        {canSend ? (
          <div className="absolute inset-x-0 z-10 mt-1 max-h-[80vh] overflow-y-auto rounded-lg border border-line bg-paper shadow-lg sm:inset-x-auto sm:right-0 sm:w-[28rem]">
            <EmailReportForm variants={variants} defaultTo={defaultTo} />
          </div>
        ) : (
          <div className="absolute inset-x-0 z-10 mt-1 min-w-[16rem] rounded-lg border border-line bg-paper p-1 text-[13px] shadow-lg sm:inset-x-auto sm:right-0 sm:w-64">
            <a href={emailHref(report, "full")} className={item}>
              <span className="block">Full P&amp;L</span>
              <span className="block text-[12px] text-mute sm:text-[11px]">Income, expenses and net income</span>
            </a>
            <a href={emailHref(report, "expenses")} className={item}>
              <span className="block">Expenses only</span>
              <span className="block text-[12px] text-mute sm:text-[11px]">Just the expense lines and total</span>
            </a>
            <p className="border-t border-line px-3 py-2 text-[12px] text-mute sm:text-[11px]">
              Opens a draft in your email app. Nothing is sent. Attach the PDF yourself if you want it included.
            </p>
          </div>
        )}
      </details>
      <DownloadMenu pdfHref={pdfHref} excelHref={excelHref} />
    </div>
  );
}
