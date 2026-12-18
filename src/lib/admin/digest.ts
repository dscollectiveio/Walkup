import { computeStatus, factsFromRow } from "@/lib/billing/entitlement-rules";
import { escapeHtml } from "@/lib/email-outbox/sanitize";
import { SITE_URL } from "@/lib/site-config";
import { attentionFlags, topSeverity, type AttentionFlag } from "./attention";
import { healthFromRow } from "./buildings";

/**
 * The daily "needs attention" note to the platform admins. Built from billing facts (billing_notice_candidates) and
 * the health flags (platform_health_core, 0108): names, flags and counts only. Written to the company's own staff, so
 * no unsubscribe link. No em dashes. Nothing is sent on a quiet day.
 */

export interface DigestItem {
  associationId: string;
  name: string;
  flags: AttentionFlag[];
}

type Row = Record<string, unknown>;

export function buildDigest(candidates: Row[], health: Row[], now: Date = new Date(), billingOn = true): DigestItem[] {
  const factsById = new Map(candidates.map((c) => [c.association_id as string, c]));
  const items: DigestItem[] = [];
  for (const h of health) {
    const id = h.association_id as string;
    const c = factsById.get(id);
    const facts = c ? factsFromRow(c) : null;
    const computed = facts ? computeStatus(facts, now) : null;
    const flags = attentionFlags(
      {
        deleted: false,
        createdAt: String(h.created_at ?? now.toISOString()),
        facts,
        status: computed?.status ?? "none",
        readOnlyFrom: computed?.readOnlyFrom ?? null,
        health: healthFromRow(h),
        billingOn,
      },
      now,
    ).filter((f) => f.severity !== "info");
    if (flags.length) items.push({ associationId: id, name: String(h.display_name ?? "Unnamed building"), flags });
  }
  return items.sort((a, b) => topSeverity(b.flags) - topSeverity(a.flags) || b.flags.length - a.flags.length || a.name.localeCompare(b.name));
}

export function renderDigest(items: DigestItem[]): { subject: string; text: string; html: string } {
  const n = items.length;
  const subject = `Walkup: ${n} ${n === 1 ? "building needs" : "buildings need"} attention`;
  const link = `${SITE_URL}/admin`;
  const lines = items.map((i) => `${i.name}: ${i.flags.map((f) => f.label).join(", ")}`);
  const text = [subject + ".", "", ...lines, "", `Open the platform admin: ${link}`].join("\n");
  const html = `<p style="font:15px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#1a2a3a">${escapeHtml(subject)}.</p><ul style="font:14px/1.6 -apple-system,Segoe UI,Arial,sans-serif;color:#1a2a3a">${items
    .map((i) => `<li><strong>${escapeHtml(i.name)}</strong>: ${escapeHtml(i.flags.map((f) => f.label).join(", "))}</li>`)
    .join("")}</ul><p style="font:14px/1.5 -apple-system,Segoe UI,Arial,sans-serif"><a href="${escapeHtml(link)}">Open the platform admin</a></p>`;
  return { subject, text, html };
}
