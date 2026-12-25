import Link from "next/link";
import { DuesTabs } from "@/components/dues-tabs";
import { createClient, getUser } from "@/lib/supabase/server";
import { Answer, Card, money } from "@/components/ui";
import { BoardOnly } from "@/components/board-only";
import { getViewer } from "@/lib/owner/viewer";
import { buildingTodayIso, longDate } from "@/lib/dates";
import { SUPPORT_EMAIL } from "@/lib/site-config";
import { sendConfig } from "@/lib/email-outbox/config";
import { displayNameFor } from "@/lib/email-outbox/sanitize";
import { dailyLimit, emailStatus, isWarmingUp, optoutWords, type SettingsRow } from "@/lib/email-outbox/status";
import { statusWords } from "@/lib/email-outbox/reasons";
import { EMAIL_KINDS, KIND_LABEL, type EmailKind } from "@/lib/email-outbox/facts";
import { DuesSetupCards } from "../setup-cards";
import { AutomationsCard } from "./automations-card";
import { BlockedList, DailyLimit, IgnoredPayersList, SendingSwitch, type RuleView } from "./settings-client";

export const dynamic = "force-dynamic";

const PAGE = 50;

/** "Nov 13, 6:26 PM" in the building's time (America/Chicago), not the server's UTC. */
function localStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d).replace(",", ",");
}
const STATUSES = ["draft", "queued", "sending", "sent", "delivered", "bounced", "complained", "failed", "skipped", "cancelled"];
const COUNTED = ["sending", "sent", "delivered", "bounced", "complained"];

const DEFAULT_RULES: Record<RuleView["kind"], Omit<RuleView, "kind">> = {
  dues_upcoming: { id: null, days: 3, minAmount: "1.00", repeatEveryDays: 7, maxReminders: 1, enabled: false, paused: false, lastRunOn: null },
  dues_overdue: { id: null, days: 7, minAmount: "1.00", repeatEveryDays: 7, maxReminders: 3, enabled: false, paused: false, lastRunOn: null },
};

export default async function EmailPage({ searchParams }: { searchParams: Promise<{ kind?: string; status?: string; unit?: string; page?: string; online?: string }> }) {
  const viewer = await getViewer();
  if (!viewer || !viewer.isStaff) {
    return (
      <BoardOnly
        what="Email from Walkup"
        why="It is where the board sets up and approves reminders, statements and notices."
        alternative={{ label: "Choose which emails you get", href: "/account?tab=notifications" }}
      />
    );
  }
  const heading = (
    <div>
      <h1 className="text-[20px] font-bold tracking-tight text-ink">HOA Dues settings</h1>
      <p className="mt-1 text-mute">How owners pay, charges and late fees, and email from Walkup. Set up once; the Collections tab is for the weekly work.</p>
      {viewer.isBoard ? <DuesTabs current="settings" /> : null}
    </div>
  );
  if (!viewer.isBoard) {
    return (
      <div className="space-y-6">
        {heading}
        <Answer status="neutral" headline="Email settings are for the board" detail="Ask a board member if you need to see what has been sent." />
      </div>
    );
  }

  const sp = await searchParams;
  const supabase = await createClient();
  // Payers the board said are never dues (0099). Empty when the table isn't there yet.
  const { data: ignoreRows } = await supabase
    .from("dues_deposit_ignores")
    .select("id, pattern, created_at")
    .not("pattern", "is", null)
    .order("created_at", { ascending: false });
  const ignoredPayers = (ignoreRows ?? []).map((r) => ({ id: r.id as string, payer: String(r.pattern).toUpperCase() }));
  const today = buildingTodayIso();
  // Automatic charging (0101). Tolerant of the columns/table not being there yet, so the page still loads.
  const { data: acRows } = await supabase.from("associations").select("dues_auto_charge, dues_auto_charge_since, dues_auto_match, dues_auto_match_since").limit(1);
  const autoCharge = Boolean(acRows?.[0]?.dues_auto_charge);
  const autoChargeSince = acRows?.[0]?.dues_auto_charge_since ? longDate(acRows[0].dues_auto_charge_since as string) : null;
  const { data: srRows } = await supabase.from("statement_rules").select("enabled, paused_at").limit(1);
  const autoStatements = Boolean(srRows?.[0]?.enabled);
  const autoStatementsPaused = Boolean(srRows?.[0]?.paused_at);
  const autoMatch = Boolean(acRows?.[0]?.dues_auto_match);
  const autoMatchSince = acRows?.[0]?.dues_auto_match_since ? longDate(acRows[0].dues_auto_match_since as string) : null;
  const since14 = new Date(Date.parse(`${today}T00:00:00Z`) - 14 * 86400000).toISOString().slice(0, 10);
  const { data: amLog } = await supabase
    .from("dues_auto_match_log")
    .select("id, amount, matched_on, payer_key, units(label)")
    .gte("matched_on", since14)
    .is("undone_at", null)
    .order("created_at", { ascending: false })
    .limit(10);
  const recentMatches = (amLog ?? []).map((r) => {
    const unit = r.units as unknown as { label: string } | { label: string }[] | null;
    return {
      id: r.id as string,
      unit: (Array.isArray(unit) ? unit[0]?.label : unit?.label) ?? "Unit",
      payer: String(r.payer_key).replace(/\b\w/g, (c) => c.toUpperCase()),
      amount: money(Number(r.amount)),
      when: longDate(r.matched_on as string),
    };
  });
  const { data: acLog } = await supabase
    .from("dues_auto_charge_log")
    .select("id, unit_id, amount, charged_on, units(label)")
    .gte("charged_on", since14)
    .is("undone_at", null)
    .order("created_at", { ascending: false })
    .limit(30);
  const recentCharges = (acLog ?? []).map((r) => {
    const unit = r.units as unknown as { label: string } | { label: string }[] | null;
    return {
      id: r.id as string,
      unit: (Array.isArray(unit) ? unit[0]?.label : unit?.label) ?? "Unit",
      amount: money(Number(r.amount)),
      label: longDate(r.charged_on as string),
    };
  });
  const page = Math.max(1, Math.trunc(Number(sp.page ?? 1)) || 1);
  const kindFilter = EMAIL_KINDS.includes(sp.kind as EmailKind) ? (sp.kind as EmailKind) : null;
  const statusFilter = STATUSES.includes(sp.status ?? "") ? sp.status! : null;
  const unitFilter = /^[0-9a-f-]{36}$/i.test(sp.unit ?? "") ? sp.unit! : null;

  let logQuery = supabase
    .from("email_outbox")
    .select("id, created_at, sent_at, to_email, to_name, kind, subject, status, skip_reason, last_error, provider_message_id, batch_id, unit_ids", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);
  if (kindFilter) logQuery = logQuery.eq("kind", kindFilter);
  if (statusFilter) logQuery = logQuery.eq("status", statusFilter);
  if (unitFilter) logQuery = logQuery.contains("unit_ids", [unitFilter]);

  const [settingsRes, rulesRes, blockedRes, optoutsRes, logRes, assocRes, unitsRes, ownersRes, recentRes] = await Promise.all([
    supabase.from("email_settings").select("sending_enabled, enabled_at, daily_cap, suspended_at, suspended_reason").maybeSingle(),
    supabase.from("reminder_rules").select("id, kind, days, min_amount, repeat_every_days, max_reminders, enabled, paused_at, last_run_on"),
    supabase.from("email_suppressions").select("email, reason, created_at").order("created_at", { ascending: false }),
    supabase.rpc("email_optouts", { p_association_id: viewer.associationId }),
    logQuery,
    supabase.from("associations").select("display_name, board_contact_email").limit(1),
    supabase.from("units").select("id, label, sort_order").order("sort_order"),
    supabase.from("unit_owners").select("person_id, unit_id, effective_to").or(`effective_to.is.null,effective_to.gte.${today}`),
    supabase
      .from("email_outbox")
      .select("claimed_at")
      .in("status", COUNTED)
      .gte("claimed_at", new Date(new Date().getTime() - 36 * 3600_000).toISOString()),
  ]);

  const settings = (settingsRes.data as SettingsRow | null) ?? null;
  const config = sendConfig();
  const status = emailStatus(config.ok, settings);
  const associationName = (assocRes.data?.[0]?.display_name as string) || "your association";
  const replyTo = (assocRes.data?.[0]?.board_contact_email as string | null) ?? "";
  const myEmail = replyTo ? "" : ((await getUser())?.email ?? "");
  const unitLabel = new Map((unitsRes.data ?? []).map((u) => [u.id as string, u.label as string]));
  const nowMs = new Date().getTime();
  const used = (recentRes.data ?? []).filter((r) => r.claimed_at && buildingTodayIso(new Date(r.claimed_at as string)) === today).length;
  const limit = settings ? dailyLimit(settings, nowMs) : 60;

  const rules: RuleView[] = (["dues_upcoming", "dues_overdue"] as const).map((kind) => {
    const r = (rulesRes.data ?? []).find((x) => x.kind === kind);
    if (!r) return { kind, ...DEFAULT_RULES[kind] };
    return {
      kind,
      id: r.id as string,
      days: r.days as number,
      minAmount: Number(r.min_amount).toFixed(2),
      repeatEveryDays: r.repeat_every_days as number,
      maxReminders: r.max_reminders as number,
      enabled: r.enabled as boolean,
      paused: Boolean(r.paused_at),
      lastRunOn: (r.last_run_on as string | null) ?? null,
    };
  });

  // Opt-outs: unit labels and what they turned off, never an address.
  const unitsByPerson = new Map<string, string[]>();
  for (const o of ownersRes.data ?? []) {
    const label = unitLabel.get(o.unit_id as string);
    if (label) unitsByPerson.set(o.person_id as string, [...(unitsByPerson.get(o.person_id as string) ?? []), label]);
  }
  const optouts = ((optoutsRes.data ?? []) as { person_id: string; dues_reminders: boolean; statements: boolean; announcements: boolean; unsubscribed_all: boolean }[]).flatMap((o) =>
    (unitsByPerson.get(o.person_id) ?? ["A former owner"]).map((label) => `${label} (${optoutWords(o)})`),
  );
  const optoutPeople = ((optoutsRes.data ?? []) as unknown[]).length;

  // Log: who started each batch.
  const rows = logRes.data ?? [];
  const batchIds = [...new Set(rows.map((r) => r.batch_id as string))];
  const { data: batches } = batchIds.length ? await supabase.from("email_batches").select("id, source, created_by").in("id", batchIds) : { data: [] };
  const creatorIds = [...new Set((batches ?? []).map((b) => b.created_by as string | null).filter((x): x is string => Boolean(x)))];
  const { data: creators } = creatorIds.length ? await supabase.from("persons").select("auth_user_id, full_name").in("auth_user_id", creatorIds) : { data: [] };
  const creatorName = new Map((creators ?? []).map((p) => [p.auth_user_id as string, p.full_name as string]));
  const sourceOf = new Map(
    (batches ?? []).map((b) => [b.id as string, b.source === "rule" ? "Rule" : creatorName.get(b.created_by as string) ?? "a board member"]),
  );
  const total = logRes.count ?? rows.length;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (over: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | null> = { kind: kindFilter, status: statusFilter, unit: unitFilter, page: String(page), ...over };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    const s = p.toString();
    return `/dues/settings${s ? `?${s}` : ""}#log`;
  };

  return (
    <div className="space-y-6">
      {heading}

      <Card navy title="Automations" hint="Things Walkup does on its own, so you don't have to remember. Reminders send only once a board admin turns them on.">
        <AutomationsCard
          upcoming={rules.find((r) => r.kind === "dues_upcoming")!}
          overdue={rules.find((r) => r.kind === "dues_overdue")!}
          sendingOn={status === "on"}
          canAdmin={viewer.isBoardAdmin}
          autoCharge={autoCharge}
          autoChargeSince={autoChargeSince}
          charges={recentCharges}
          autoMatch={autoMatch}
          autoMatchSince={autoMatchSince}
          matches={recentMatches}
          autoStatements={autoStatements}
          autoStatementsPaused={autoStatementsPaused}
        />
      </Card>

      <DuesSetupCards returnNotice={sp.online ?? null} />

      <div id="email-status" className="scroll-mt-20"><Card navy title="Status">
        {status === "suspended" ? (
          <Answer status="bad" headline="Sending is paused by Walkup" detail={`${settings?.suspended_reason || "Contact support."} Write to ${SUPPORT_EMAIL}.`} />
        ) : status === "not_set_up" && !config.ok ? (
          <Answer status="neutral" headline="Emails open as drafts in your email app" detail="Set up sending to let Walkup send them after you approve." />
        ) : status === "off" ? (
          <Answer
            status="neutral"
            headline="Sending is off"
            detail="Reminders and statements open in your own email app. Turn sending on to send them from Walkup after you approve them."
          >
            <SendingSwitch enabled={false} canAdmin={viewer.isBoardAdmin} contact={replyTo || myEmail} />
          </Answer>
        ) : (
          <Answer
            status="good"
            headline="Sending is on"
            detail={`Walkup sends as "${displayNameFor(associationName)}" and replies go to ${replyTo}.${
              used >= limit ? ` Today's limit of ${limit} emails is reached${settings && isWarmingUp(settings, nowMs) ? " (it is lower in the first week)" : ""}. The rest go out tomorrow.` : ""
            }`}
          >
            <SendingSwitch enabled canAdmin={viewer.isBoardAdmin} contact={replyTo} />
          </Answer>
        )}
        <p className="mt-3 text-[13px] text-mute">
          Everything Walkup sends is built from a template and your books, plus a short note you may add. Walkup never emails a bank account number.
          <span className="ml-1">
            <Link href="/dues#collections" className="text-ink underline underline-offset-2">
              Open Collections
            </Link>
          </span>
        </p>
      </Card>
      </div>

      {status === "on" && viewer.isBoardAdmin && settings && used >= limit ? (
        <Card navy title="Daily limit">
          <DailyLimit cap={settings.daily_cap} />
        </Card>
      ) : null}

      <Card navy title="Blocked addresses">
        {(blockedRes.data ?? []).length === 0 ? (
          <p className="text-[13px] text-mute">No address is blocked. An address is blocked when it bounces or someone reports an email as spam.</p>
        ) : (
          <BlockedList
            canAdmin={viewer.isBoardAdmin}
            items={(blockedRes.data ?? []).map((b) => ({ email: b.email as string, reason: b.reason as string, date: longDate(b.created_at as string) }))}
          />
        )}
      </Card>

      <Card navy title="Payers that aren't dues" hint="Deposits from these payers never show up in Needs you on HOA Dues. They stay on the bank feed.">
        {ignoredPayers.length === 0 ? (
          <p className="text-[13px] text-mute">None yet. After you mark a deposit &ldquo;Not dues&rdquo; you can choose &ldquo;Always&rdquo; for its payer.</p>
        ) : (
          <IgnoredPayersList canAdmin={viewer.isBoardAdmin} items={ignoredPayers} />
        )}
      </Card>

      <Card navy title="Opt-outs">
        {optoutPeople === 0 ? (
          <p className="text-[13px] text-mute">Nobody has opted out of email.</p>
        ) : (
          <p className="text-[13px] text-ink">
            {optoutPeople} owner{optoutPeople === 1 ? " has" : "s have"} opted out of some email: {optouts.join(", ")}
          </p>
        )}
      </Card>

      <section id="log">
        <Card navy title="Send log">
          <form method="get" action="/dues/settings" className="mb-4 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="log-kind" className="block text-[12px] font-medium text-ink">
                Kind
              </label>
              <select id="log-kind" name="kind" defaultValue={kindFilter ?? ""} className="mt-1 min-h-[44px] rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] text-ink sm:text-[13px]">
                <option value="">All</option>
                {EMAIL_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="log-status" className="block text-[12px] font-medium text-ink">
                Status
              </label>
              <select id="log-status" name="status" defaultValue={statusFilter ?? ""} className="mt-1 min-h-[44px] rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] text-ink sm:text-[13px]">
                <option value="">All</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {statusWords(s, {}).replace(/:.*/, "")}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="log-unit" className="block text-[12px] font-medium text-ink">
                Unit
              </label>
              <select id="log-unit" name="unit" defaultValue={unitFilter ?? ""} className="mt-1 min-h-[44px] rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] text-ink sm:text-[13px]">
                <option value="">All</option>
                {(unitsRes.data ?? []).map((u) => (
                  <option key={u.id as string} value={u.id as string}>
                    {u.label as string}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="inline-flex min-h-[44px] items-center rounded-md border border-line-strong bg-paper px-4 text-[13px] font-medium text-ink hover:bg-fill">
              Filter
            </button>
          </form>

          {rows.length === 0 ? (
            <p className="text-[13px] text-mute">Nothing has been sent yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((r) => {
                const manual = String(r.provider_message_id ?? "").startsWith("manual:");
                const when = localStamp((r.sent_at ?? r.created_at) as string);
                const isDraft = r.status === "draft";
                const who = sourceOf.get(r.batch_id as string) ?? "a board member";
                return (
                  <li key={r.id as string} className="py-3 text-[13px]">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="font-medium text-ink">{(r.to_name as string | null) ?? "Owner"}</span>
                      <span className="text-[12px] text-mute">{when}</span>
                    </div>
                    <div className="break-all text-[12px] text-mute">{r.to_email as string}</div>
                    <div className="mt-1 text-ink">
                      {KIND_LABEL[r.kind as EmailKind] ?? (r.kind as string)}
                      {r.subject ? <span className="text-mute">: {r.subject as string}</span> : null}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-mute">
                      {isDraft ? (
                        <span>
                          Drafted {who === "Rule" ? "by a rule" : `by ${who}`} · {when}
                        </span>
                      ) : (
                        <>
                          <span>
                            {statusWords(r.status as string, {
                              manual,
                              reason: r.skip_reason as string | null,
                              error: r.last_error ? String(r.last_error).slice(0, 120) : null,
                            })}
                          </span>
                          <span>{who === "Rule" ? "Rule" : `By ${who}`}</span>
                        </>
                      )}
                      {r.provider_message_id && !manual ? <span className="font-mono">{String(r.provider_message_id).slice(0, 12)}</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {pages > 1 ? (
            <div className="mt-4 flex items-center justify-between text-[13px]">
              {page > 1 ? (
                <Link href={qs({ page: String(page - 1) })} className="inline-flex min-h-[44px] items-center text-ink underline underline-offset-2">
                  Newer
                </Link>
              ) : (
                <span />
              )}
              <span className="text-mute">
                Page {page} of {pages}
              </span>
              {page < pages ? (
                <Link href={qs({ page: String(page + 1) })} className="inline-flex min-h-[44px] items-center text-ink underline underline-offset-2">
                  Older
                </Link>
              ) : (
                <span />
              )}
            </div>
          ) : null}
        </Card>
      </section>
    </div>
  );
}
