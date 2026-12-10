import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { buildingTodayIso } from "@/lib/dates";
import { SENDER_TIME_BUDGET_MS, sendConfig } from "@/lib/email-outbox/config";
import { senderSite } from "@/lib/email-outbox/deps";
import { resendSender, runSender, type SenderDeps } from "@/lib/email-outbox/send-batch";
import { serviceRpc } from "@/lib/email-outbox/service-rpc";
import { isAnnual } from "@/lib/statements/period";
import { OwnerStatementPdf } from "@/lib/statements/pdf-document";
import { PAYMENT_NOTE, type StatementData } from "@/lib/statements/data";
import { totalsOf } from "@/lib/statements/summary";
import type { StatementLine } from "@/lib/owner/statement";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Sending a few dozen messages at under two a second can outlast the default limit.
export const maxDuration = 300;

/** Constant-time check of the bearer secret; hashing first keeps the length from leaking. */
function bearerMatches(header: string | null, secret: string): boolean {
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}

/**
 * The statement PDF for a queued monthly statement. There is no signed-in reader here, so the figures come from
 * email_statement_pdf_data (service role only). The owner's mailing address is left off: it is read through the
 * signed-in board's access, which the job does not have.
 */
async function statementPdf({ unitId, from, to }: { unitId: string; from: string; to: string }): Promise<Uint8Array | null> {
  try {
    const res = await serviceRpc<{
      association_name: string | null;
      unit_label: string;
      position: StatementData["position"];
      owners: string[];
      lines: StatementLine[];
    }>("email_statement_pdf_data", { p_unit_id: unitId, p_from: from, p_to: to });
    if (res.error || !res.data) return null;
    const d = res.data;
    const data: StatementData = {
      associationName: d.association_name || "Your association",
      unit: { id: unitId, label: d.unit_label },
      ownerNames: d.owners,
      mailingAddress: null,
      from,
      to,
      generatedOn: buildingTodayIso(),
      allHistory: false,
      lines: d.lines,
      totals: totalsOf(d.lines),
      position: d.position,
      paymentNote: PAYMENT_NOTE,
    };
    return await renderToBuffer(OwnerStatementPdf({ data, annual: isAnnual(from, to) }));
  } catch (cause) {
    console.error("[walkup-email] statement_pdf_failed", (cause as Error).name);
    return null;
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Daily standing-rule run (DECISIONS #36, money spec 5.2). Vercel Cron calls
 * it with `Authorization: Bearer $CRON_SECRET`; there is no signed-in person,
 * so it uses the service key, and only through serviceRpc(), which can call
 * six named functions and cannot read a table. What it may send is decided in
 * SQL: rules a board admin switched on, one email per person per week, the
 * daily and hourly limits, never to an opted-out or bounced address.
 *
 * It also queues last month's owner statements on the 1st for associations that turned that on (0103), and the
 * sender attaches each PDF, built here from service-only figures. Manual statement and announcement batches still
 * need a signed-in session, so they wait for "Resume sending" on the review page.
 *
 * Calling it twice in a day sends nothing new: each rule runs once a day
 * (reminder_rules.last_run_on) and each message is claimed once.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 500 });
  if (!bearerMatches(request.headers.get("authorization"), cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const config = sendConfig();
  if (!config.ok) return NextResponse.json({ skipped: config.reason });

  const today = buildingTodayIso();
  const rules = await serviceRpc<{ association_id: string; batch_id: string; queued: number }[]>("email_run_rules", { p_today: today });
  if (rules.error) {
    console.error("[walkup-email] run_rules_failed", rules.error.code ?? "-");
    return NextResponse.json({ error: "Could not run the reminder rules." }, { status: 500 });
  }

  const statements = await serviceRpc<{ association_id: string; batch_id: string; queued: number }[]>("email_run_statement_rule", { p_today: today });
  if (statements.error) console.error("[walkup-email] run_statement_rule_failed", statements.error.code ?? "-");

  const deps: SenderDeps = {
    rpc: ((name: "email_claim" | "email_mark_sent" | "email_mark_failed", args: Record<string, unknown>) => serviceRpc(name, args)) as SenderDeps["rpc"],
    loadAnnouncement: async () => null,
    loadStatementPdf: statementPdf,
    send: resendSender(config),
    sleep: wait,
    now: () => Date.now(),
    today: () => today,
  };
  const outcome = await runSender({ batchId: null, deps, config, site: senderSite, budgetMs: SENDER_TIME_BUDGET_MS, maxMessages: 150 });

  const purged = await serviceRpc<number>("email_purge", { p_months: 24 });
  if (purged.error) console.error("[walkup-email] purge_failed", purged.error.code ?? "-");

  // Counts only: no address, name or amount leaves this route.
  return NextResponse.json({
    rules: (rules.data ?? []).map((r) => ({ queued: r.queued })),
    statements: (Array.isArray(statements.data) ? statements.data : []).map((r) => ({ queued: r.queued })),
    sent: outcome.sent,
    failed: outcome.failed,
    remaining: outcome.remaining,
    stoppedBecause: outcome.stoppedBecause,
    purged: purged.data ?? 0,
  });
}
