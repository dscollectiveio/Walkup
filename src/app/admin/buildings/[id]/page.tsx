import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Card, Empty, Restricted } from "@/components/ui";
import { billingEnabled, planByKey } from "@/lib/billing/config";
import { billingDate } from "@/lib/billing/copy";
import { buildAdminBuildings, COMP_KIND_LABELS } from "@/lib/admin/buildings";
import { AdminBillingRowActions, ResolveRefundButtons } from "../../billing/admin-billing-forms";
import { FlagPill, StatusPill } from "../../status-pill";
import { AddNoteForm, DeleteNoteButton, EmailSuspendForm } from "./notes-and-email";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Building · Platform admin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROLE_LABEL: Record<string, string> = {
  board_admin: "Admin",
  board_member: "Admin",
  accountant: "Admin (read-only, expires)",
  property_manager: "Property manager",
  attorney: "Attorney",
  observer: "Observer",
};

const NOTICE_LABELS: Record<string, string> = {
  price_change: "Price change",
  read_only: "Read-only",
  early_access_end: "Early access ends",
  founding_charge: "Founding year ends",
  tier_change: "Plan changes at renewal",
};

const CONNECT_LABEL: Record<string, string> = {
  none: "Not set up",
  started: "Started, not finished",
  ready: "Ready to take payments",
  disconnected: "Disconnected",
};

const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }) : null;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-mute">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] text-ink">{children}</dd>
    </div>
  );
}

/**
 * View 2: one building (platform admin only). Account and subscription facts, the existing comp and trial actions,
 * who is involved, setup health, notices, refunds, recent Stripe events and Doug's private notes. Counts, flags and
 * dates only: no ledger, bank, document or owner detail is read here (DECISIONS #31).
 */
export default async function AdminBuildingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (isAdmin !== true) return <Restricted what="platform settings" />;

  const [overview, billing, health, noticeRes, refundRes, eventRes, noteRes] = await Promise.all([
    supabase.rpc("platform_buildings_overview"),
    supabase.rpc("billing_admin_overview"),
    supabase.rpc("platform_buildings_health"),
    supabase.rpc("billing_admin_notices"),
    supabase.rpc("billing_admin_refunds"),
    supabase.rpc("platform_webhook_events", { p_association_id: id }),
    supabase.rpc("platform_notes_for", { p_association_id: id }),
  ]);
  const b = buildAdminBuildings(
    (overview.data ?? []) as Record<string, unknown>[],
    (billing.data ?? []) as Record<string, unknown>[],
    (health.data ?? []) as Record<string, unknown>[],
    new Date(),
    billingEnabled(),
  ).find((r) => r.id === id);
  if (!b) notFound();

  const notices = ((noticeRes.data ?? []) as { association_id: string; kind: string; effective_on: string; recipients: number; delivered: number }[]).filter((n) => n.association_id === id);
  const refunds = ((refundRes.data ?? []) as { id: string; association_id: string; kind: string; reason: string | null; plan_key: string | null; charged_on: string | null; status: string; created_at: string; requested_by: string | null }[]).filter((r) => r.association_id === id);
  const events = (eventRes.data ?? []) as { type: string; received_at: string; processed_at: string | null; outcome: string | null }[];
  const notes = (noteRes.data ?? []) as { id: string; body: string; created_at: string }[];
  const f = b.facts;
  const h = b.health;
  const plan = planByKey(f?.planKey);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin" className="text-[13px] text-ink underline underline-offset-2">
          ← All buildings
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-[20px] font-bold tracking-tight text-ink">{b.name}</h1>
          <StatusPill status={b.status} />
        </div>
        <p className="mt-1 text-mute">
          {[b.city, b.state].filter(Boolean).join(", ") || "Location not set"} · signed up {billingDate(b.createdAt)} · {b.units} {b.units === 1 ? "unit" : "units"}
        </p>
        {b.flags.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {b.flags.map((fl) => (
              <FlagPill key={fl.key} label={fl.label} severity={fl.severity} />
            ))}
          </div>
        ) : null}
      </div>

      <Card navy title="Account and subscription">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <Row label="Subscription">{b.subscription}</Row>
          <Row label="Plan">{plan ? `${plan.name}${f?.billingInterval === "year" ? ", yearly" : f?.billingInterval === "month" ? ", monthly" : ""}` : "None"}</Row>
          <Row label="Renews or ends">{b.endsOn ? billingDate(b.endsOn) : "None"}</Row>
          <Row label="Cancels at period end">{f?.cancelAtPeriodEnd ? "Yes" : "No"}</Row>
          <Row label="Payment failed">{f?.paymentFailedAt ? billingDate(f.paymentFailedAt) : "No"}</Row>
          <Row label="Terms accepted">{h?.termsAcceptedAt ? billingDate(h.termsAcceptedAt) : "Not recorded"}</Row>
          <Row label="Stripe customer">
            {b.stripeCustomerId ? (
              <a href={`https://dashboard.stripe.com/customers/${b.stripeCustomerId}`} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">
                {b.stripeCustomerId}
              </a>
            ) : (
              "None"
            )}
          </Row>
          <Row label="Stripe subscription">
            {b.stripeSubscriptionId ? (
              <a href={`https://dashboard.stripe.com/subscriptions/${b.stripeSubscriptionId}`} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">
                {b.stripeSubscriptionId}
              </a>
            ) : (
              "None"
            )}
          </Row>
          <Row label="Last Stripe sync">{when(b.stripeSyncedAt) ?? "Never"}</Row>
          <Row label="Comp">
            {f?.compActive || f?.compKind
              ? `${COMP_KIND_LABELS[f.compKind ?? ""] ?? f.compKind}${f.compExpiresOn ? ` until ${billingDate(f.compExpiresOn)}` : ", no end"}${f.compActive ? "" : " (not started or ended)"}${b.compReason ? `. ${b.compReason}` : ""}`
              : "None"}
            {b.pastComps > 0 ? ` (${b.pastComps} earlier)` : ""}
          </Row>
        </dl>
        {b.deleted ? null : (
          <div className="mt-4 border-t border-line pt-4">
            <AdminBillingRowActions associationId={b.id} name={b.name} compActive={f?.compActive ?? false} compKind={f?.compKind ?? null} subscriptionId={b.stripeSubscriptionId} />
          </div>
        )}
      </Card>

      <Card navy title="Setup and health" hint="Flags only. Walkup does not show you this building's books, bank, documents or owners.">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <Row label="Bank">{h ? (h.bankError ? "Connection error" : h.bankConnected ? "Connected" : "Not connected") : "Unknown"}</Row>
          <Row label="Stripe Connect (dues payments)">{h ? (CONNECT_LABEL[h.connectStatus] ?? h.connectStatus) : "Unknown"}</Row>
          <Row label="Email sending">
            {h ? (h.emailSuspendedAt ? `Suspended ${billingDate(h.emailSuspendedAt)}${h.emailSuspendedReason ? `: ${h.emailSuspendedReason}` : ""}` : h.emailSending ? "On" : "Off (the board has not turned it on)") : "Unknown"}
          </Row>
          <Row label="An admin has signed in">{h ? (h.adminSignedIn ? "Yes" : "Never") : "Unknown"}</Row>
          <Row label="Anyone last signed in">{h?.lastSignInAt ? when(h.lastSignInAt) : "Never"}</Row>
          <Row label="Owners with access">{b.ownersWithAccess}</Row>
        </dl>
        {b.deleted ? null : (
          <div className="mt-4 border-t border-line pt-4">
            <EmailSuspendForm associationId={b.id} name={b.name} suspended={Boolean(h?.emailSuspendedAt)} />
          </div>
        )}
      </Card>

      <Card navy title="People">
        {b.people.length === 0 ? (
          <Empty>Nobody has a role beyond owner here yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-[11px] font-medium uppercase tracking-wide text-mute">
                  <th scope="col" className="py-1.5 pr-3 font-medium">Name</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Email</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Role</th>
                  <th scope="col" className="py-1.5 font-medium">Last signed in</th>
                </tr>
              </thead>
              <tbody>
                {b.people.map((p) => (
                  <tr key={`${p.name}-${p.email ?? ""}`} className="border-b border-line last:border-0">
                    <td className="py-1.5 pr-3 font-medium text-ink">{p.name}</td>
                    <td className="break-all py-1.5 pr-3 text-ink">{p.email ?? <span className="text-mute">No email</span>}</td>
                    <td className="py-1.5 pr-3 text-ink">{[...new Set((p.roles ?? []).map((r) => ROLE_LABEL[r] ?? r))].join(", ")}</td>
                    <td className="py-1.5 text-mute">{p.last_sign_in_at ? billingDate(p.last_sign_in_at) : "Never"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[12px] text-mute">Owners are counted, not listed: {b.ownersWithAccess} with access.</p>
      </Card>

      {refunds.length > 0 || notices.length > 0 ? (
        <Card navy title="Notices and refunds">
          {refunds.length > 0 ? (
            <ul className="divide-y divide-line">
              {refunds.map((r) => (
                <li key={r.id} className="space-y-2 py-3 text-[13px]">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium text-ink">{r.kind === "offer" ? "Took the stay offer" : "Asked for a yearly refund"}</span>
                    <span className={r.status === "open" ? "font-medium text-warning-text" : "text-mute"}>{r.status === "open" ? "Open" : r.status === "done" ? "Done" : "Dismissed"}</span>
                  </div>
                  <p className="text-[12px] text-mute">
                    {r.requested_by ?? "A board admin"} · {planByKey(r.plan_key)?.name ?? "Plan"} yearly{r.charged_on ? `, charged ${billingDate(r.charged_on)}` : ""} · asked {billingDate(r.created_at)}
                  </p>
                  {r.reason ? <p className="text-ink">&ldquo;{r.reason}&rdquo;</p> : null}
                  {r.status === "open" ? <ResolveRefundButtons requestId={r.id} /> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {notices.length > 0 ? (
            <ul className={`divide-y divide-line ${refunds.length > 0 ? "mt-3 border-t border-line" : ""}`}>
              {notices.map((n, i) => (
                <li key={`${n.kind}-${n.effective_on}-${i}`} className="py-2 text-[13px] text-ink">
                  {NOTICE_LABELS[n.kind] ?? n.kind} on {billingDate(n.effective_on)}
                  <span className="text-mute"> · {n.recipients === 0 ? "waiting to be emailed" : `${n.delivered} of ${n.recipients} emailed`}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      ) : null}

      <Card navy title="Recent Stripe events" hint="The last 20 events Stripe sent about this building. A failed one means the plan shown here may be out of date: use Refresh from Stripe above.">
        {events.length === 0 ? (
          <Empty>No Stripe events yet.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {events.map((e, i) => (
              <li key={`${e.received_at}-${i}`} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-[13px]">
                <span className="break-all text-ink">{e.type}</span>
                <span className={e.outcome === "failed" ? "font-medium text-bad-text" : "text-mute"}>
                  {e.outcome ?? "pending"} · {when(e.received_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card navy title="Private notes" hint="Only platform admins can read these.">
        <AddNoteForm associationId={b.id} />
        {notes.length > 0 ? (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {notes.map((n) => (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-[13px]">
                <div className="min-w-0">
                  <p className="whitespace-pre-wrap break-words text-ink">{n.body}</p>
                  <p className="mt-0.5 text-[12px] text-mute">{when(n.created_at)}</p>
                </div>
                <DeleteNoteButton associationId={b.id} noteId={n.id} />
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    </div>
  );
}
