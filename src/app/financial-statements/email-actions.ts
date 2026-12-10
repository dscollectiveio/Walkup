"use server";

import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { guardWriteCurrent } from "@/lib/billing/entitlement";
import { notConfiguredCopy, sendConfig } from "@/lib/email-outbox/config";
import { fromHeader, escapeHtml, cleanHeaderText } from "@/lib/email-outbox/sanitize";
import { sendViaResend } from "@/lib/email-outbox/resend";
import { LEGAL_ADDRESS, LEGAL_ENTITY } from "@/lib/site-config";
import { parseEmailListDetailed } from "@/lib/email/mailto";
import { buildReportPdf } from "./export/pdf/build";

const MAX_RECIPIENTS = 5;

/**
 * Board only: email a period's financial report from Walkup with the PDF of that same period attached. The PDF is
 * built here from the same loader as the Download button (never taken from the browser), and the message is the
 * text the board member saw and edited. Replies go to the sender. Nothing is stored beyond what Resend keeps.
 */
export async function sendFinancialReport(input: {
  /** The query string of the PDF link on the page: which period(s) and view. */
  pdfQuery: string;
  to: string;
  subject: string;
  message: string;
}): Promise<{ ok: true; sentTo: string[]; filename: string } | { error: string }> {
  const readOnly = await guardWriteCurrent();
  if (readOnly) return readOnly as never;
  const config = sendConfig();
  if (!config.ok) return { error: notConfiguredCopy(config.reason) };

  const { emails, invalid } = parseEmailListDetailed(String(input.to ?? ""));
  if (emails.length === 0) return { error: "Add at least one email address to send this to." };
  if (invalid.length > 0) return { error: `This doesn't look like an email address: ${invalid[0]}` };
  if (emails.length > MAX_RECIPIENTS) return { error: `Send to ${MAX_RECIPIENTS} people or fewer at a time.` };

  const message = String(input.message ?? "").trim().slice(0, 20_000);
  if (!message) return { error: "The message is empty." };
  const subject = cleanHeaderText(String(input.subject ?? ""), 200);
  if (!subject) return { error: "Add a subject." };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const senderEmail = auth.user?.email;
  if (!senderEmail) return { error: "Sign in again to send this." };

  const { data: associations } = await supabase.from("associations").select("id, display_name").limit(1);
  const association = associations?.[0];
  if (!association) return { error: "Could not find your building." };
  const { data: isBoard } = await supabase.rpc("is_board", { assoc: association.id });
  if (isBoard !== true) return { error: "Only board members can email the report." };

  const built = await buildReportPdf(supabase, new URLSearchParams(String(input.pdfQuery ?? "").replace(/^\?/, "")));
  if (!built.ok) return { error: built.status === 403 ? "You can't send these statements." : built.error };

  const footer = [
    `Sent by Walkup on behalf of ${association.display_name} at the request of ${senderEmail}. Reply to this email to reach them.`,
    `Walkup is operated by ${LEGAL_ENTITY}, ${LEGAL_ADDRESS}.`,
  ];
  const text = [message, "", "--", ...footer].join("\n");
  const html =
    `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;color:#1B2A41">` +
    `<pre style="font-family:inherit;white-space:pre-wrap;margin:0">${escapeHtml(message)}</pre>` +
    `<div style="margin-top:20px;border-top:1px solid #ddd;padding-top:10px;font-size:12px;color:#5f6b7a">${footer.map(escapeHtml).join("<br>")}</div></div>`;
  const attachment = { filename: built.filename, content: built.buffer.toString("base64") };

  const sentTo: string[] = [];
  for (const to of emails) {
    const result = await sendViaResend(config.apiKey, {
      from: fromHeader(association.display_name, config.from),
      to,
      replyTo: senderEmail,
      subject,
      text,
      html,
      headers: {},
      attachments: [attachment],
      tags: [
        { name: "kind", value: "financial_report" },
        { name: "association", value: association.id },
      ],
      idempotencyKey: `wk-fr-${randomUUID()}`,
    });
    if (!result.ok) {
      const done = sentTo.length ? ` It did reach ${sentTo.join(", ")}.` : "";
      return { error: `Could not send to ${to}: ${result.message}${done}` };
    }
    sentTo.push(to);
  }
  return { ok: true, sentTo, filename: built.filename };
}
