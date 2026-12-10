import { renderToBuffer } from "@react-pdf/renderer";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FinancialStatementPdf } from "../../pdf-document";
import { buildReport, loadForReport, reportFilename, type Report } from "../../report";
import type { PeriodGrain, ViewMode } from "../../periods";

/**
 * The PDF for the period (or periods) a set of page parameters names. One place builds it, so the Download button and
 * the email that carries it as an attachment can never disagree. Read through the signed-in reader's own access.
 */
export async function buildReportPdf(
  supabase: SupabaseClient,
  params: URLSearchParams,
): Promise<{ ok: true; buffer: Buffer; filename: string; report: Report } | { ok: false; status: number; error: string }> {
  const view: ViewMode = params.get("view") === "expenses" ? "expenses" : "total";
  const period: PeriodGrain =
    params.get("period") === "quarterly" ? "quarterly" : params.get("period") === "annual" ? "annual" : "monthly";
  const offset = Math.max(0, Math.trunc(Number(params.get("offset") ?? 0)) || 0);

  const loaded = await loadForReport(supabase, { query: params, period, offset });
  if (loaded === "restricted") return { ok: false, status: 403, error: "Not authorized." };
  const report = buildReport(loaded.statements, { compare: loaded.compare, blank: loaded.blank });
  if (!report) return { ok: false, status: 404, error: "No fiscal year is set up yet." };

  const buffer = await renderToBuffer(<FinancialStatementPdf report={report} view={view} />);
  const filename = reportFilename(report, view === "total" ? "full" : "expenses");
  return { ok: true, buffer: Buffer.from(buffer), filename, report };
}
