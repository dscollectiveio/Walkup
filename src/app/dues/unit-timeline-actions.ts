"use server";

import { createClient } from "@/lib/supabase/server";
import { buildingTodayIso } from "@/lib/dates";
import type { StatementLine } from "@/lib/owner/statement";
import { upcomingInstallment } from "@/lib/dues/installments";
import type { DuesFrequency } from "@/lib/dues/period";
import { buildMoneyRows, type Balance, type ChargeInfo, type PaymentInfo, type RawLine } from "@/lib/dues/timeline";

/** One line of a unit's history. Money rows carry an amount and the balance after; emails carry neither. */
export interface TimelineRow {
  key: string;
  /** YYYY-MM-DD in the building's time. */
  date: string;
  text: string;
  /** "automatically", a board member's name, or null. */
  by: string | null;
  amountCents: number | null;
  balance: Balance | null;
  /** A drafted reminder the board can mark as sent by hand. */
  draftId: string | null;
}

/** Something that will be charged later: shown without a balance. */
export interface ComingUpRow {
  key: string;
  date: string;
  text: string;
  amountCents: number;
}

export interface UnitTimeline {
  today: string;
  comingUp: ComingUpRow[];
  history: TimelineRow[];
}

const EMAIL_KINDS = ["dues_reminder", "late_fee_notice", "statement", "annual_statement"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const toCents = (v: string | number | null | undefined) => Math.round(Number(v ?? 0) * 100);

/**
 * Everything that has happened on one unit, newest first, and what is scheduled to come: charges, payments (with how
 * they were paid and whether Walkup did it), reminders and statements. Read through the signed-in reader's own access,
 * so an owner or stranger gets nothing back. The books are the source of truth for money; the send history for email.
 */
export async function loadUnitTimeline(unitId: string): Promise<{ timeline: UnitTimeline } | { error: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(unitId)) return { error: "That unit could not be found." };
  const supabase = await createClient();
  const today = buildingTodayIso();

  const stmt = await supabase.rpc("unit_statement", { p_unit_id: unitId, p_from: null, p_to: null });
  if (stmt.error) return { error: "Could not read this unit's history." };
  const statementLines = ((stmt.data ?? []) as unknown as StatementLine[]).filter((l) => l.kind !== "opening" && l.line_date);

  const [payRes, matchRes, chargeLogRes, chargeRes, assocRes, planRes, mailRes] = await Promise.all([
    supabase.from("payments").select("id, method, journal_entry_id").eq("unit_id", unitId),
    supabase.from("dues_auto_match_log").select("entry_id").eq("unit_id", unitId).is("undone_at", null),
    supabase.from("dues_auto_charge_log").select("charge_id").eq("unit_id", unitId).is("undone_at", null),
    supabase.from("assessment_charges").select("id, charge_type, period_start, due_on, journal_entry_id").eq("unit_id", unitId),
    supabase.from("associations").select("dues_due_day, dues_late_fee_grace_days").limit(1),
    supabase
      .from("assessment_schedules")
      .select("id, frequency, total_amount, starts_on, ends_on, is_special, charge_on")
      .eq("unit_id", unitId)
      .or(`ends_on.is.null,ends_on.gte.${today}`),
    supabase
      .from("email_outbox")
      .select("id, kind, status, created_at, sent_at, batch_id")
      .contains("unit_ids", [unitId])
      .in("kind", EMAIL_KINDS)
      .neq("status", "skipped")
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const graceDays = Math.max(0, Number(assocRes.data?.[0]?.dues_late_fee_grace_days ?? 0));
  const dueDay = Number(assocRes.data?.[0]?.dues_due_day ?? 1) || 1;

  // Allocations of this unit's payments, and who made each entry.
  const paymentIds = (payRes.data ?? []).map((p) => p.id as string);
  const entryIds = [
    ...(payRes.data ?? []).map((p) => p.journal_entry_id as string | null),
    ...(chargeRes.data ?? []).map((c) => c.journal_entry_id as string | null),
  ].filter((x): x is string => !!x);
  const batchIds = [...new Set((mailRes.data ?? []).map((m) => m.batch_id as string))];
  const [allocRes, entryRes, batchRes] = await Promise.all([
    paymentIds.length ? supabase.from("payment_allocations").select("payment_id, charge_id, amount").in("payment_id", paymentIds) : { data: [] },
    entryIds.length ? supabase.from("journal_entries").select("id, created_by").in("id", entryIds) : { data: [] },
    batchIds.length ? supabase.from("email_batches").select("id, source, created_by").in("id", batchIds) : { data: [] },
  ]);
  const creatorIds = [
    ...new Set(
      [...(entryRes.data ?? []).map((e) => e.created_by as string | null), ...(batchRes.data ?? []).map((b) => b.created_by as string | null)].filter(
        (x): x is string => !!x,
      ),
    ),
  ];
  const { data: people } = creatorIds.length ? await supabase.from("persons").select("auth_user_id, full_name").in("auth_user_id", creatorIds) : { data: [] };
  const nameOf = new Map((people ?? []).map((p) => [p.auth_user_id as string, p.full_name as string]));
  const creatorOfEntry = new Map((entryRes.data ?? []).map((e) => [e.id as string, (e.created_by as string | null) ?? null]));

  const autoMatched = new Set((matchRes.data ?? []).map((m) => m.entry_id as string));
  const autoCharged = new Set((chargeLogRes.data ?? []).map((c) => c.charge_id as string));
  const whoMade = (entryId: string | null): string | null => {
    const id = entryId ? creatorOfEntry.get(entryId) : null;
    return id ? (nameOf.get(id) ?? null) : null;
  };

  const charges = new Map<string, ChargeInfo>();
  for (const c of chargeRes.data ?? []) {
    charges.set(c.id as string, {
      type: c.charge_type as string,
      periodStart: c.period_start as string,
      dueOn: c.due_on as string,
      by: autoCharged.has(c.id as string) ? "automatically" : whoMade(c.journal_entry_id as string | null),
    });
  }
  const payments = new Map<string, PaymentInfo>();
  for (const p of payRes.data ?? []) {
    const entry = p.journal_entry_id as string | null;
    payments.set(p.id as string, {
      method: (p.method as string | null) ?? null,
      by: entry && autoMatched.has(entry) ? "automatically" : whoMade(entry),
      allocations: (allocRes.data ?? [])
        .filter((a) => a.payment_id === p.id)
        .map((a) => ({ chargeId: a.charge_id as string, cents: toCents(a.amount as string) })),
    });
  }

  const raw: RawLine[] = statementLines.map((l) => ({
    seq: l.seq,
    date: (l.line_date as string).slice(0, 10),
    kind: l.kind === "charge" ? "charge" : l.kind === "payment" ? "payment" : "adjustment",
    cents: Math.abs(toCents(l.kind === "charge" ? l.charge : l.kind === "payment" ? l.payment : (l.adjustment ?? l.charge ?? l.payment))),
    balanceCents: toCents(l.balance),
    chargeId: l.charge_id ?? null,
    paymentId: l.payment_id ?? null,
    description: l.description ?? null,
  }));

  const history: TimelineRow[] = buildMoneyRows(raw, charges, payments, today, graceDays).map((r) => ({
    key: r.key,
    date: r.date,
    text: r.text,
    by: r.by,
    amountCents: r.amountCents,
    balance: r.balance,
    draftId: null,
  }));

  const batchInfo = new Map((batchRes.data ?? []).map((b) => [b.id as string, b]));
  const mailRows: TimelineRow[] = [];
  for (const m of mailRes.data ?? []) {
    const at = (m.sent_at ?? m.created_at) as string;
    const status = m.status as string;
    const isStatement = m.kind === "statement" || m.kind === "annual_statement";
    const noun = isStatement ? "Statement" : m.kind === "late_fee_notice" ? "Late-fee notice" : "Reminder";
    const text =
      status === "draft"
        ? `${noun} drafted`
        : status === "queued" || status === "sending"
          ? `${noun} on its way`
          : status === "bounced"
            ? `${noun} bounced`
            : status === "failed"
              ? `${noun} could not be sent`
              : `${noun} sent`;
    const batch = batchInfo.get(m.batch_id as string);
    const by = batch ? (batch.source === "rule" ? "automatically" : (nameOf.get(batch.created_by as string) ?? null)) : null;
    mailRows.push({
      key: `m-${m.id}`,
      date: buildingTodayIso(new Date(at)),
      text,
      by,
      amountCents: null,
      balance: null,
      draftId: status === "draft" ? (m.id as string) : null,
    });
  }

  // Emails first within a day, then money, newest first.
  const merged = [...mailRows, ...history].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (a.amountCents === null ? 0 : 1) - (b.amountCents === null ? 0 : 1);
  });

  // Coming up: only what a saved plan or a scheduled contribution will charge, and nothing that is already due.
  const comingUp: ComingUpRow[] = [];
  const planChargedStarts = new Set(
    (chargeRes.data ?? []).filter((c) => c.charge_type === "assessment").map((c) => c.period_start as string),
  );
  for (const s of planRes.data ?? []) {
    if (s.is_special) {
      const on = s.charge_on as string | null;
      const year = on?.slice(0, 4);
      const alreadyCharged = (chargeRes.data ?? []).some((c) => c.charge_type === "special_assessment" && c.period_start === `${year}-01-01`);
      if (on && on > today && !alreadyCharged) {
        comingUp.push({ key: `u-${s.id}`, date: on, text: "Extra reserve contribution", amountCents: toCents(s.total_amount as string) });
      }
      continue;
    }
    if (s.total_amount === null) continue;
    const next = upcomingInstallment(s.frequency as DuesFrequency, s.starts_on as string, (s.ends_on as string | null) ?? null, today, dueDay, planChargedStarts);
    // An installment due today is "due now", not "coming up".
    if (next && next.dueOn > today) {
      comingUp.push({
        key: `u-${s.id}`,
        date: next.dueOn,
        text: `${MONTHS[Number(next.periodStart.slice(5, 7)) - 1]} dues`,
        amountCents: toCents(s.total_amount as string),
      });
    }
  }
  comingUp.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  return { timeline: { today, comingUp, history: merged } };
}
