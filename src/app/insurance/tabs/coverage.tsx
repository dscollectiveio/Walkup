import Link from "next/link";
import { Answer, Card, Empty, HEADER_BUTTON } from "@/components/ui";
import { LINE_COVERAGE, LINE_KEYS, LINE_LABEL, coverageShort, type LineKey } from "@/lib/insurance/coverage";
import { dismissalFor, type Finding, type runCoverageCheck } from "@/lib/insurance/coverage-check";
import { FACT_LABEL } from "@/lib/insurance/facts";
import { rowText } from "@/lib/insurance/fields";
import { formatMoney, formatPhone, longDate, shortDay, telHref } from "@/lib/insurance/format";
import { addMonthsClamped, perUnitCost, premiumTotals } from "@/lib/insurance/premium";
import {
  INSURER_PAYEE_PATTERN, loadInsuranceBanners, loadOwnerSummary, ownerSummaryStalenessFor, stalenessSentence,
  type InsuranceBanner, type InsuranceContext, type PolicyWithStatus, type Supabase,
} from "@/lib/insurance/queries";
import { daysBetween, effectiveSections, linesInForce, byNewestStart } from "@/lib/insurance/status";
import { toCents } from "@/lib/money/cents";
import { previewKind } from "@/lib/documents/preview";
import { PolicyDocument } from "../components/policy-document";
import { ImportUploader } from "../components/insurance-uploader";
import { MarkRequestDone } from "../components/mark-request-done";
import { ReadBanners } from "../components/read-banner";
import { FindingCard, RestoreButton } from "../components/finding-card";
import { QuestionsRow, RequiredRow, TrackBillsRow, shortTitle } from "../components/needs-attention";
import { PolicyRow } from "../components/policy-row";
import { ClaimStatusChip } from "../components/status-chip";
import { btnGhost, btnPrimary, linkClass } from "../components/styles";
import { YEAR_SELECT, YearByYear, type YearRow } from "../components/year-by-year";
import type { ClaimRow } from "../claims-panel";

/**
 * Your coverage (the Insurance page's first tab): what the building is covered for in one table, the one
 * "Needs attention" list, what it costs, and who to ask. Every fact appears once.
 */

type Check = ReturnType<typeof runCoverageCheck>;

const STALE_BANNER_ORDER = ["read:", "owner_requests", "owner_summary", "dup_bills:"];

function bannerRank(b: InsuranceBanner): number {
  const i = STALE_BANNER_ORDER.findIndex((p) => b.key === p || b.key.startsWith(p));
  return i === -1 ? STALE_BANNER_ORDER.length : i;
}

const MAIN_LINES: LineKey[] = ["property", "liability", "do", "crime"];
const OPTIONAL_LINES = LINE_KEYS.filter((l) => !MAIN_LINES.includes(l));
const RENEWAL_BANNER_DAYS = 90;

type Cover = ReturnType<typeof linesInForce>[LineKey];
interface DocRow { id: string; title: string | null; filename: string; mime_type: string | null }

/** The grid every coverage row uses: five columns from sm up; on a phone, coverage and status, then insurer and premium, then renewal. */
const rowGrid =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.7fr)_6rem_7rem_minmax(0,1.5fr)] sm:items-baseline sm:gap-x-4";

function Dot({ className }: { className: string }) {
  return <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-full ${className}`} />;
}

export async function CoverageTab({
  supabase,
  ctx,
  policies,
  check,
  aiOn,
  stateName,
}: {
  supabase: Supabase;
  ctx: InsuranceContext;
  policies: PolicyWithStatus[];
  check: Check;
  aiOn: boolean;
  stateName: string;
}) {
  const assoc = ctx.association.id;
  const today = ctx.todayIso;
  const nonArchived = policies.filter((p) => p.status !== "archived");
  const inForce = nonArchived.filter((p) => p.status === "active");
  const upcoming = policies.filter((p) => p.status === "upcoming");
  const ended = policies.filter((p) => p.status === "expired" || p.status === "replaced");
  const archived = policies.filter((p) => p.status === "archived");

  const [agentRes, bankRes] = await Promise.all([
    supabase
      .from("insurance_contacts")
      .select("id, name, person_name, kind, email, phone, website_url")
      .eq("association_id", assoc)
      .eq("is_current_agent", true)
      .is("archived_at", null)
      .limit(1)
      .maybeSingle(),
    ctx.canRead
      ? supabase
          .from("bank_transactions")
          .select("description, posted_on, amount::text")
          .eq("association_id", assoc)
          .lt("amount", 0)
          .gte("posted_on", addMonthsClamped(today, -18))
          .order("posted_on", { ascending: false })
          .limit(500)
      : Promise.resolve({ data: [] }),
  ]);
  type Agent = { id: string; name: string; person_name: string | null; kind: string; email: string | null; phone: string | null; website_url: string | null };
  let agent = (agentRes.data ?? null) as Agent | null;
  const master = inForce.filter((p) => p.coverage === "property").sort(byNewestStart)[0] ?? null;
  if (!agent && master && rowText(master, "agent_contact_id")) {
    const { data } = await supabase
      .from("insurance_contacts")
      .select("id, name, person_name, kind, email, phone, website_url")
      .eq("id", rowText(master, "agent_contact_id") as string)
      .maybeSingle();
    agent = (data ?? null) as Agent | null;
  }

  // -------------------------------------------------------------------------
  // Empty state: no policies at all.
  if (nonArchived.length === 0 && policies.length === 0) {
    if (!ctx.isBoard) {
      return (
        <Card navy title="Coverage">
          <Empty>No policies are recorded yet. A board member can add them.</Empty>
        </Card>
      );
    }
    const hint = !agent
      ? ((bankRes.data ?? []) as { description: string; posted_on: string }[]).find((t) => INSURER_PAYEE_PATTERN.test(t.description)) ?? null
      : null;
    return (
      <div className="space-y-6">
        <Card navy title="Set up insurance" hint="Know what is covered and never miss a renewal. Start with your declarations page.">
          <div className="max-w-2xl space-y-4">
            <p className="text-[13px] text-ink">
              {aiOn
                ? "Upload the declarations page from each policy (master, liability, D&O, and any others). Walkup reads the limits, deductibles and dates, and you check them before anything is saved."
                : "Upload your declarations page to keep it on file, then enter the key figures. It takes about 5 minutes."}
            </p>
            <ImportUploader aiOn={aiOn} />
            <p className="text-[12px] text-mute">
              Which pages? The declarations page is usually the first 1 to 3 pages. A whole renewal package works too: Walkup finds each
              policy in it. Taking photos? Add every page of the declarations in one go.
            </p>
            <div className="flex flex-col gap-2 text-[13px]">
              <Link
                href={agent ? `/insurance/emails/new?kind=documents_request&contact=${agent.id}` : "/insurance/emails/new?kind=documents_request"}
                className={linkClass}
              >
                Don&rsquo;t have them? Ask your agent to send them.
              </Link>
              {hint ? (
                <p className="text-mute">
                  Your books show a payment to &ldquo;{hint.description}&rdquo; on {longDate(hint.posted_on)}. That may be your insurer.
                </p>
              ) : null}
              <Link href="/insurance/policies/new" className={linkClass}>
                Or enter a policy by hand
              </Link>
            </div>
          </div>
        </Card>
        <Card navy title="While you're here">
          <p className="text-[13px] text-ink">
            Tell Walkup about the building so it can check your coverage.{" "}
            <Link href="/insurance/facts" className={linkClass}>
              About the building
            </Link>
          </p>
        </Card>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Everything else on the tab, loaded together.
  const [banners, ownerSummary, bills, budget, claimsRes, history, dismissalRes] = await Promise.all([
    ctx.isBoard ? loadInsuranceBanners(supabase, assoc, today) : Promise.resolve([] as InsuranceBanner[]),
    ctx.isBoard ? loadOwnerSummary(supabase, assoc) : Promise.resolve(null),
    supabase.from("recurring_bills").select("id, name, insurance_policy_id, is_active").eq("association_id", assoc).eq("is_active", true),
    (async () => {
      const { data: years } = await supabase.from("fiscal_years").select("id").eq("association_id", assoc).lte("starts_on", today).gte("ends_on", today);
      const ids = ((years ?? []) as { id: string }[]).map((y) => y.id);
      if (ids.length === 0) return [] as { name: string; type: string; budgeted: string }[];
      const { data } = await supabase.from("budget_vs_actual").select("name, type, budgeted::text").in("fiscal_year_id", ids);
      return (data ?? []) as unknown as { name: string; type: string; budgeted: string }[];
    })(),
    supabase
      .from("insurance_claims")
      .select("id, policy_id, date_of_loss, description, status, amount_paid::text")
      .eq("association_id", assoc)
      .order("date_of_loss", { ascending: false }),
    supabase
      .from("insurance_year_over_year")
      .select(YEAR_SELECT)
      .eq("association_id", assoc)
      .order("coverage")
      .order("effective_from", { ascending: false }),
    supabase
      .from("insurance_finding_dismissals")
      .select("id, rule_id, policy_id, finding_key, reason, dismissed_by, created_at")
      .eq("association_id", assoc),
  ]);
  const billRows = (bills.data ?? []) as { id: string; name: string; insurance_policy_id: string | null }[];
  const allBanners = [...banners];
  if (ctx.isBoard) {
    for (const p of inForce) {
      const carrier = p.carrier_name.trim().toLowerCase();
      const mine = billRows.filter(
        (b) => b.name.trim().toLowerCase().startsWith(carrier) && (b.insurance_policy_id === null || b.insurance_policy_id === p.id),
      );
      if (carrier && mine.length > 1) {
        allBanners.push({ key: `dup_bills:${p.id}`, tone: "attention", text: `You may be tracking the ${p.carrier_name} premium twice.`, href: "/bills", action: "Review bills" });
      }
    }
  }
  allBanners.sort((a, b) => bannerRank(a) - bannerRank(b));
  const ownerRequest = allBanners.find((b) => b.key === "owner_requests");

  // -------------------------------------------------------------------------
  // Banners above the table: a policy that ended, a renewal saved, a renewal inside 90 days.
  const covered = new Set(nonArchived.filter((p) => p.status === "active" || p.status === "upcoming").map((p) => p.coverage));
  const lapsed = nonArchived
    .filter((p) => p.status === "expired" && !p.renewed && !covered.has(p.coverage))
    .sort((a, b) => b.effective_to.localeCompare(a.effective_to))[0];
  const renewedSoon = inForce
    .filter((p) => p.renewed && p.successor_id)
    .map((p) => ({ p, next: policies.find((x) => x.id === p.successor_id) }))
    .filter((x) => x.next && x.next.status === "upcoming")
    .sort((a, b) => a.p.effective_to.localeCompare(b.p.effective_to))[0];
  const renewing = inForce
    .filter((p) => !p.renewed)
    .map((p) => ({ p, days: daysBetween(today, p.effective_to) }))
    .filter((x) => x.days >= 0 && x.days <= RENEWAL_BANNER_DAYS)
    .sort((a, b) => a.days - b.days);
  const firstRenewal = renewing[0] ?? null;
  const renewingTogether = firstRenewal ? renewing.filter((x) => x.p.effective_to === firstRenewal.p.effective_to) : [];
  const renewalWords = !firstRenewal
    ? ""
    : renewingTogether.length > 1
      ? renewingTogether.length === 2 && inForce.length === 2
        ? "Both policies renew"
        : `${renewingTogether.length} policies renew`
      : `${firstRenewal.p.coverage_stated === false ? `The ${firstRenewal.p.carrier_name} policy` : coverageShort(firstRenewal.p.coverage)} renews`;
  // Kinds the table below has no row for: "Other", and a policy saved with only an insurer and a renewal date.
  const unlisted = inForce.filter((p) => p.coverage === "other");
  const unstated = unlisted.some((p) => p.coverage_stated === false);

  // -------------------------------------------------------------------------
  // Coverage table: one row per line, with the policy that gives it.
  const lines = linesInForce(inForce);
  const live = check.findings.filter((f) => !f.dismissed);
  const dismissed = check.findings.filter((f) => f.dismissed);
  const required = live.filter((f) => f.severity === "gap" || f.notOnFile);
  // Every open question for the agent is one list, whether the check calls it "ask" or "good to know".
  const isAsk = (f: Finding) => !f.notOnFile && (f.severity === "ask" || (f.severity === "info" && !!f.question));
  const asks = live.filter(isAsk);
  const notes = live.filter((f) => (f.severity === "info" || f.severity === "needs_info") && !f.notOnFile && !isAsk(f));
  const missing = check.missingFacts;
  const policyById = new Map(inForce.map((p) => [p.id, p]));

  const anchorFor = (f: Finding) => (isAsk(f) ? "attn-questions" : `attn-${f.id}`);
  const lineStatus = (l: LineKey) => {
    const on = live.filter((f) => f.line === l);
    const cover = lines[l];
    if (!cover) {
      const req = on.find((f) => f.notOnFile);
      if (req) return { kind: "required" as const, href: `#${anchorFor(req)}` };
      if (l === "crime" && ctx.unitCount < 6) return { kind: "not_needed" as const };
      return { kind: "absent" as const, line: l };
    }
    const open = on.filter((f) => (f.severity === "gap" || isAsk(f)) && !f.notOnFile);
    // A policy on file with no limit written down reads as fine unless it says so: one more thing to check.
    const noLimit = !cover.limit && cover.policies.some((x) => !!policyById.get(x.id) && x.coverage === LINE_COVERAGE[l]);
    if (open.length > 0) return { kind: "questions" as const, n: open.length + (noLimit ? 1 : 0), href: `#${anchorFor(open[0])}` };
    if (noLimit) return { kind: "questions" as const, n: 1, href: `/insurance/policies/${cover.policies[0].id}/edit`, check: true };
    return { kind: "ok" as const };
  };

  const statusCell = (l: LineKey) => {
    const s = lineStatus(l);
    switch (s.kind) {
      case "ok":
        return (
          <span className="inline-flex items-center gap-1.5 font-medium text-good-text">
            <Dot className="bg-good" /> OK
          </span>
        );
      case "questions":
        return (
          <a href={s.href} className="inline-flex min-h-[44px] items-center gap-1.5 font-medium text-ink underline-offset-2 hover:underline sm:min-h-0">
            <Dot className="bg-warning" /> {s.n} {"check" in s ? "to check" : "to ask your agent"}
          </a>
        );
      case "required":
        return (
          <span className="block">
            <span className="inline-flex items-center gap-1.5 font-medium text-bad-text">
              <Dot className="bg-bad" /> Not on file · required
            </span>
            {ctx.isBoard ? (
              <a href={s.href} className="block min-h-[44px] text-[12px] text-ink underline underline-offset-2 sm:min-h-0">
                Add or get quotes
              </a>
            ) : null}
          </span>
        );
      case "not_needed":
        return <span className="text-mute">Not required under 6 units</span>;
      default:
        return (
          <span className="block text-mute">
            Not on file
            {ctx.isBoard ? (
              <Link href={`/insurance/import?coverage=${LINE_COVERAGE[s.line]}`} className="block min-h-[44px] text-[12px] text-ink underline underline-offset-2 sm:min-h-0">
                Add a policy
              </Link>
            ) : null}
          </span>
        );
    }
  };

  const coverRow = (l: LineKey, cover: Cover) => {
    const ps = cover ? cover.policies.map((x) => policyById.get(x.id)).filter((p): p is PolicyWithStatus => !!p) : [];
    return (
      <li key={l} className={`${rowGrid} py-3 text-[13px]`}>
        <span className="min-w-0">
          <span className="font-medium text-ink">{LINE_LABEL[l]}</span>
          {cover?.limit ? (
            <span className="figures block text-[12px] text-mute">{formatMoney(cover.limit)} limit</span>
          ) : cover && ps.some((p) => p.coverage === LINE_COVERAGE[l]) ? (
            <span className="block text-[12px] text-mute">Limit not recorded</span>
          ) : null}
        </span>
        <span className="min-w-0 sm:col-start-2">
          {ps.length === 0 ? (
            <span className="text-mute max-sm:hidden">—</span>
          ) : (
            ps.map((p) => {
              const number = rowText(p, "policy_number");
              return (
                <span key={p.id} className="block">
                  <Link href={`/insurance/policies/${p.id}`} className="text-ink underline-offset-2 hover:underline">
                    {p.carrier_name}
                  </Link>
                  {number ? <span className="text-mute"> · {number}</span> : null}
                </span>
              );
            })
          )}
        </span>
        <span className="figures text-right text-ink max-sm:col-start-2 max-sm:row-start-2 sm:col-start-3">
          {ps.length === 0 ? (
            <span className="text-mute max-sm:hidden">—</span>
          ) : (
            ps.map((p) =>
              p.coverage === LINE_COVERAGE[l] ? (
                <span key={p.id} className="block">
                  {formatMoney(p.annual_premium) ?? <span className="text-mute">Not added yet</span>}
                </span>
              ) : (
                <span key={p.id} className="block text-[12px] text-mute">
                  In the {coverageShort(p.coverage).toLowerCase()} premium
                </span>
              )
            )
          )}
        </span>
        <span className="figures text-ink max-sm:col-span-2 sm:col-start-4">
          {ps.length === 0 ? (
            <span className="text-mute max-sm:hidden">—</span>
          ) : (
            ps.map((p) => (
              <span key={p.id} className="block">
                <span className="text-mute sm:hidden">Renews </span>
                {shortDay(p.effective_to)}
              </span>
            ))
          )}
        </span>
        <span className="min-w-0 max-sm:col-start-2 max-sm:row-start-1 max-sm:text-right sm:col-start-5">{statusCell(l)}</span>
      </li>
    );
  };

  const optionalOnFile = OPTIONAL_LINES.filter((l) => lines[l]);

  // Declarations pages behind the policies in force.
  const sourceIds = [...new Set(inForce.map((p) => rowText(p, "source_document_id")).filter((v): v is string => !!v))];
  const docRows = sourceIds.length
    ? ((await supabase.from("documents").select("id, title, filename, mime_type").in("id", sourceIds).is("deleted_at", null)).data ?? [])
    : [];
  const docById = new Map((docRows as DocRow[]).map((d) => [d.id, d]));
  const policyDocs = inForce
    .map((p) => {
      const id = rowText(p, "source_document_id");
      const doc = id ? docById.get(id) : null;
      return doc ? { policy: p, doc } : null;
    })
    .filter((x): x is { policy: PolicyWithStatus; doc: DocRow } => x !== null);

  const list = (rows: PolicyWithStatus[]) => (
    <ul className="divide-y divide-line">
      {rows.map((p) => (
        <PolicyRow key={p.id} policy={p} todayIso={today} />
      ))}
    </ul>
  );

  // -------------------------------------------------------------------------
  // Needs attention.
  const dismissals = ((dismissalRes.data ?? []) as {
    id: string; rule_id: string; policy_id: string | null; finding_key: string; reason: string; dismissed_by: string | null; created_at: string;
  }[]);
  const userIds = [...new Set(dismissals.map((d) => d.dismissed_by).filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (userIds.length) {
    const { data } = await supabase.from("persons").select("auth_user_id, full_name").in("auth_user_id", userIds);
    for (const p of (data ?? []) as { auth_user_id: string; full_name: string }[]) names.set(p.auth_user_id, p.full_name);
  }
  const policyLabel = (id: string | null) => {
    const p = id ? policies.find((x) => x.id === id) : null;
    return p ? `${p.carrier_name} ${coverageShort(p.coverage).toLowerCase()}` : null;
  };
  const answerPolicy = (f: Finding) => {
    const p = (f.policyId ? policies.find((x) => x.id === f.policyId) : null) ?? master ?? null;
    const updatedAt = p ? rowText(p, "updated_at") : null;
    return p && updatedAt ? { id: p.id, updatedAt } : null;
  };

  const billed = new Set(billRows.map((b) => b.insurance_policy_id).filter(Boolean));
  const untracked = ctx.isBoard ? inForce.filter((p) => !billed.has(p.id) && p.annual_premium && p.effective_from) : [];
  let accounts: { id: string; name: string }[] = [];
  if (untracked.length > 0) {
    const { data } = await supabase.from("accounts").select("id, name").eq("association_id", assoc).eq("type", "expense").eq("is_active", true).order("code");
    accounts = (data ?? []) as { id: string; name: string }[];
  }
  const insuranceAccount = accounts.find((a) => /insurance/i.test(a.name)) ?? null;

  const factsHref = `/insurance/facts?only=${missing.join(",")}`;
  const factWords = missing.slice(0, 2).map((k) => FACT_LABEL[k].replace(/\?$/, "")).join(", ");
  const attentionCount = required.length + (asks.length > 0 ? 1 : 0) + (missing.length > 0 ? 1 : 0) + (untracked.length > 0 ? 1 : 0);

  // -------------------------------------------------------------------------
  // Cost.
  const total = premiumTotals(inForce);
  const noPremium = inForce.filter((p) => !p.annual_premium).length;
  const perUnit = noPremium ? null : perUnitCost(total, ctx.unitCount);
  let lastChange: string | null = null;
  if (master) {
    const { data } = await supabase.from("insurance_year_over_year").select("change_percent::text").eq("policy_id", master.id).maybeSingle();
    lastChange = (data as { change_percent: string | null } | null)?.change_percent ?? null;
  }
  const assessments = budget.filter((b) => b.type === "income" && /assessment|dues/i.test(b.name)).reduce((s, r) => s + (r.budgeted ? toCents(r.budgeted) : 0), 0);
  const share = assessments > 0 && !noPremium ? (toCents(total) * 1000) / assessments : null;
  const historyRows = (history.data ?? []) as unknown as YearRow[];
  const splitSources = policies.filter((p) => p.status !== "archived" && p.coverage === "property" && effectiveSections(p).includes("liability"));
  const splitIds = new Set(
    historyRows
      .filter((h) => h.coverage === "general_liability" && h.change_percent === null && splitSources.some((p) => p.effective_from !== null && h.effective_from !== null && p.effective_from < h.effective_from))
      .map((h) => h.policy_id),
  );

  // -------------------------------------------------------------------------
  // Agent, claims and owners.
  const claims = (claimsRes.data ?? []) as unknown as {
    id: string; policy_id: string; date_of_loss: string; description: string; status: ClaimRow["status"]; amount_paid: string | null;
  }[];
  const claimsPhone = master ? rowText(master, "claims_phone") : null;
  const claimsTel = claimsPhone ? telHref(claimsPhone) : null;
  const agentTel = agent?.phone ? telHref(agent.phone) : null;
  const agentFor = agent ? inForce.filter((p) => rowText(p, "agent_contact_id") === agent!.id) : [];
  const agentForWords =
    agentFor.length === 0
      ? null
      : agentFor.length === inForce.length && inForce.length === 2
        ? "both policies"
        : agentFor.map((p) => coverageShort(p.coverage).toLowerCase()).join(", ");
  let ownersStale: string | null = null;
  if (ctx.isBoard && ownerSummary?.published && ownerSummary.published_at) {
    ownersStale = stalenessSentence(await ownerSummaryStalenessFor(supabase, ownerSummary, today));
  }
  const published = !!(ownerSummary?.published && ownerSummary.published_at);

  const lapsedHref = lapsed ? `/insurance/policies/${lapsed.id}/renew` : null;

  return (
    <div className="space-y-6">
      {ctx.isBoard ? (
        <ReadBanners
          banners={allBanners}
          extra={ownerRequest?.ownerRequestId ? { owner_requests: <MarkRequestDone requestId={ownerRequest.ownerRequestId} /> } : undefined}
        />
      ) : null}
      {lapsed ? (
        <Answer status="bad" headline={`Your ${coverageShort(lapsed.coverage).toLowerCase()} policy ended on ${longDate(lapsed.effective_to)}.`}>
          {ctx.isBoard && lapsedHref ? (
            <Link href={lapsedHref} className={btnGhost}>
              Add the renewal
            </Link>
          ) : null}
        </Answer>
      ) : null}
      {renewedSoon?.next ? (
        <Answer
          status="good"
          headline={`${coverageShort(renewedSoon.p.coverage)} renewal is saved.${renewedSoon.next.effective_from ? ` The new policy starts ${longDate(renewedSoon.next.effective_from)}.` : ""}`}
        />
      ) : null}
      {firstRenewal ? (
        <section className="flex flex-wrap items-center justify-between gap-3 border-l-[3px] border-warning bg-warning-tint px-5 py-3">
          <p className="min-w-0 flex-1 basis-[18rem] text-[13px] leading-relaxed text-warning-text">
            <span className="font-bold">
              {renewalWords} {shortDay(firstRenewal.p.effective_to)} · {firstRenewal.days} {firstRenewal.days === 1 ? "day" : "days"}.
            </span>{" "}
            Start quotes now; agencies usually need 30 to 60 days.
          </p>
          {ctx.isBoard ? (
            <Link href="/insurance?view=market" className={btnPrimary}>
              Get quotes
            </Link>
          ) : null}
        </section>
      ) : null}

      <div id="policies" className="scroll-mt-4">
        <Card
          navy
          title="Coverage"
          action={
            ctx.isBoard ? (
              <details className="relative">
                <summary className={`${HEADER_BUTTON} cursor-pointer list-none`}>Add a policy</summary>
                <ul className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-line bg-paper py-1 shadow-lg">
                  <li>
                    <Link href="/insurance/import" className="flex min-h-[44px] items-center px-4 text-[13px] text-ink hover:bg-fill">
                      Import a policy
                    </Link>
                  </li>
                  <li>
                    <Link href="/insurance/policies/new" className="flex min-h-[44px] items-center px-4 text-[13px] text-ink hover:bg-fill">
                      Enter by hand
                    </Link>
                  </li>
                </ul>
              </details>
            ) : null
          }
        >
          {unlisted.length > 0 ? (
            <div className="mb-4 rounded-lg border border-line bg-bone px-4 py-2">
              {unstated ? (
                <p className="pt-1 text-[13px] text-ink">
                  Open a policy below and choose Edit to say what kind it is. Until then, Walkup can&rsquo;t count it in the checks.
                </p>
              ) : null}
              <ul className="divide-y divide-line">
                {unlisted.map((p) => (
                  <PolicyRow key={p.id} policy={p} todayIso={today} />
                ))}
              </ul>
            </div>
          ) : null}
          <div className="text-[13px]">
            <div className={`${rowGrid} border-b border-line pb-2 text-mute max-sm:hidden`} role="row">
              <span className="font-medium">Coverage</span>
              <span className="font-medium">Insurer and policy number</span>
              <span className="text-right font-medium">Premium</span>
              <span className="font-medium">Renews</span>
              <span className="font-medium">Status</span>
            </div>
            <ul className="divide-y divide-line">
              {MAIN_LINES.map((l) => coverRow(l, lines[l]))}
              <li className="py-1">
                <details className="group">
                  <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-[13px] text-ink">
                    <span>
                      <span aria-hidden="true" className="mr-1 inline-block text-mute transition-transform group-open:rotate-90">›</span>
                      Umbrella and {OPTIONAL_LINES.length - 1} other optional kinds
                    </span>
                    <span className="text-[12px] text-mute">{optionalOnFile.length > 0 ? `${optionalOnFile.length} on file` : "None on file"}</span>
                  </summary>
                  <ul className="divide-y divide-line border-t border-line">{OPTIONAL_LINES.map((l) => coverRow(l, lines[l]))}</ul>
                </details>
              </li>
            </ul>
          </div>

          {upcoming.length > 0 ? (
            <div className="mt-3 border-t border-line pt-3">
              <h3 className="text-[13px] font-bold text-ink">Starting soon ({upcoming.length})</h3>
              {list(upcoming)}
            </div>
          ) : null}
          {policyDocs.length > 0 ? (
            <details className="mt-3 border-t border-line pt-1 text-[13px]">
              <summary className="min-h-[44px] cursor-pointer py-3 font-medium text-ink">Policy documents ({policyDocs.length})</summary>
              <ul className="divide-y divide-line">
                {policyDocs.map(({ policy, doc }) => {
                  const name = `${policy.carrier_name} ${coverageShort(policy.coverage).toLowerCase()}`;
                  return (
                    <li key={policy.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="min-w-0">
                        <span className="font-medium text-ink">{name}</span>
                        <span className="ml-2 break-all text-[12px] text-mute">{doc.title || doc.filename}</span>
                      </span>
                      <PolicyDocument documentId={doc.id} heading={name} filename={doc.filename} kind={previewKind(doc.mime_type)} />
                    </li>
                  );
                })}
              </ul>
            </details>
          ) : null}
          {ended.length > 0 ? (
            <details className="mt-3 border-t border-line pt-1 text-[13px]">
              <summary className="min-h-[44px] cursor-pointer py-3 font-medium text-ink">Ended or replaced ({ended.length})</summary>
              {list(ended)}
            </details>
          ) : null}
          {ctx.isBoard && archived.length > 0 ? (
            <details className="mt-3 border-t border-line pt-1 text-[13px]">
              <summary className="min-h-[44px] cursor-pointer py-3 font-medium text-ink">Archived ({archived.length})</summary>
              {list(archived)}
            </details>
          ) : null}
        </Card>
      </div>

      <section id="needs-attention" className="scroll-mt-4 rounded-xl border border-line bg-paper">
        <header className="rounded-t-[7px] band bg-ink px-5 py-3">
          <h2 className="eyebrow text-paper">{attentionCount > 0 ? `Needs attention · ${attentionCount}` : "Needs attention"}</h2>
        </header>
        {attentionCount > 0 ? (
          <>
            <ul className="divide-y divide-line px-5">
              {required.map((f) => (
                <RequiredRow key={f.id} finding={f} stateName={stateName} canEdit={ctx.isBoard} answerPolicy={answerPolicy(f)} policyLabel={policyLabel(f.policyId)} />
              ))}
              {asks.length > 0 ? (
                <QuestionsRow
                  findings={asks}
                  stateName={stateName}
                  canEdit={ctx.isBoard}
                  agent={agent ? { id: agent.id, name: agent.name } : null}
                  policyLabels={Object.fromEntries(asks.map((f) => [f.id, policyLabel(f.policyId)]))}
                  answerPolicies={Object.fromEntries(asks.map((f) => [f.id, answerPolicy(f)]))}
                />
              ) : null}
              {missing.length > 0 ? (
                <li className="py-3">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1 sm:flex-nowrap">
                    <span aria-hidden="true" className="mt-[7px] inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-warning" />
                    <p className="min-w-0 flex-1 basis-[14rem] text-[13px] leading-snug">
                      <span className="font-bold text-ink">
                        Answer {missing.length} building {missing.length === 1 ? "question" : "questions"} so Walkup can check everything
                      </span>{" "}
                      <span className="text-mute">
                        ({factWords}
                        {missing.length > 2 ? `, +${missing.length - 2}` : ""})
                      </span>
                    </p>
                    {ctx.isBoard ? (
                      <Link
                        href={factsHref}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-line-strong bg-paper px-3 text-[12px] font-medium text-ink hover:bg-fill max-sm:ml-[22px]"
                      >
                        Answer {missing.length} quick {missing.length === 1 ? "question" : "questions"}
                      </Link>
                    ) : null}
                  </div>
                </li>
              ) : null}
              {untracked.length > 0 ? (
                <TrackBillsRow
                  items={untracked.map((p) => ({ policyId: p.id, label: coverageShort(p.coverage) }))}
                  categories={accounts}
                  defaultCategoryId={insuranceAccount?.id ?? null}
                />
              ) : null}
            </ul>
          </>
        ) : (
          <p className="px-5 py-4 text-[13px] text-mute">Nothing needs attention.</p>
        )}
        {check.legalChecks === "not_illinois" ? (
          <p className="px-5 pb-3 text-[12px] text-mute">Walkup&rsquo;s legal checks cover Illinois only. The other checks still apply.</p>
        ) : null}
        {notes.length > 0 ? (
          <details className="border-t border-line px-5 py-1">
            <summary className="min-h-[44px] cursor-pointer py-3 text-[13px] font-medium text-ink">Good to know ({notes.length})</summary>
            <div className="space-y-3 pb-4">
              {notes.map((f) => (
                <FindingCard key={f.id} finding={f} stateName={stateName} policyLabel={policyLabel(f.policyId)} canEdit={ctx.isBoard} answerPolicy={answerPolicy(f)} />
              ))}
            </div>
          </details>
        ) : null}
        {dismissed.length > 0 ? (
          <details className="border-t border-line px-5 py-1">
            <summary className="min-h-[44px] cursor-pointer py-3 text-[13px] font-medium text-ink">Dismissed ({dismissed.length})</summary>
            <ul className="divide-y divide-line pb-2">
              {dismissed.map((f) => {
                const d = dismissalFor(dismissals.map((x) => ({ ...x, ruleId: x.rule_id, policyId: x.policy_id, findingKey: x.finding_key })), f);
                const who = d?.dismissed_by ? names.get(d.dismissed_by) : null;
                return (
                  <li key={f.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-[13px]">
                    <div className="min-w-0">
                      <div className="font-medium text-ink">{shortTitle(f)}</div>
                      <div className="mt-0.5 text-mute">
                        &ldquo;{f.dismissed?.reason}&rdquo;
                        {who ? ` · ${who}` : ""}
                        {d ? ` · ${longDate(d.created_at)}` : ""}
                      </div>
                    </div>
                    {ctx.isBoard && d ? <RestoreButton dismissalId={d.id} /> : null}
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}
      </section>

      <Card navy title="Cost">
        <div className="space-y-4">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="figures text-[20px] font-semibold text-ink">{noPremium > 0 && noPremium === inForce.length ? "Not added yet" : `${formatMoney(total) ?? "$0"} a year`}</span>
            <span className="text-[13px] text-mute">
              {[
                noPremium > 0 && noPremium < inForce.length ? `${noPremium} ${noPremium === 1 ? "policy has" : "policies have"} no premium yet` : null,
                perUnit ? `${formatMoney(perUnit.perMonth, { cents: true })} per unit a month` : null,
                share !== null ? `${(Math.round(share) / 10).toFixed(1)}% of what owners pay in dues` : null,
                lastChange !== null ? `${lastChange.startsWith("-") ? "" : "+"}${lastChange.replace(/\.0$/, "")}% at last renewal` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </p>
          {historyRows.length === 0 ? <Empty>No policies recorded yet.</Empty> : <YearByYear rows={historyRows} splitIds={splitIds} unstatedIds={new Set(policies.filter((p) => p.coverage_stated === false).map((p) => p.id))} />}
        </div>
      </Card>

      <Card navy title="Agent, claims and owners">
        <div className="divide-y divide-line text-[13px]">
          <div className="space-y-2 pb-4">
            {agent ? (
              <>
                <p className="text-ink">
                  <span className="font-bold">{agent.name}</span>
                  {agentForWords ? <span className="text-mute"> · agent for {agentForWords}</span> : null}
                </p>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-mute">
                  {agentTel && agent.phone ? (
                    <a href={agentTel} className="figures inline-flex min-h-[44px] items-center underline underline-offset-2 sm:min-h-0">
                      {formatPhone(agent.phone)}
                    </a>
                  ) : null}
                  {agent.email ? (
                    <a href={`mailto:${agent.email}`} className="inline-flex min-h-[44px] items-center break-all underline underline-offset-2 sm:min-h-0">
                      {agent.email}
                    </a>
                  ) : null}
                </p>
                {ctx.isBoard ? (
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/insurance/emails/new?kind=certificate_request&contact=${agent.id}`} className={btnGhost}>
                      Ask for a certificate
                    </Link>
                    <Link href="/insurance/claims/new" className={btnGhost}>
                      Report a claim
                    </Link>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-mute">No agent recorded. {ctx.isBoard ? "Add one from a policy, or in Get quotes." : "A board member can add one."}</p>
            )}
            {master && claimsPhone ? (
              <p className="text-mute">
                {master.carrier_name} claims:{" "}
                {claimsTel ? (
                  <a href={claimsTel} className="figures inline-block whitespace-nowrap py-2.5 font-medium text-ink underline underline-offset-2 sm:py-0">
                    {formatPhone(claimsPhone)}
                  </a>
                ) : (
                  <span className="figures">{claimsPhone}</span>
                )}
              </p>
            ) : null}
          </div>

          <div className="space-y-2 py-4">
            {claims.length === 0 ? (
              <p className="text-mute">No claims recorded</p>
            ) : (
              <ul className="divide-y divide-line">
                {claims.map((c) => {
                  const p = policies.find((x) => x.id === c.policy_id);
                  return (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                      <span className="min-w-0 text-ink">
                        <span className="figures text-mute">{shortDay(c.date_of_loss)}</span> · {c.description}
                        {p ? (
                          <>
                            {" "}
                            ·{" "}
                            <Link href={`/insurance/policies/${p.id}`} className="underline underline-offset-2">
                              {coverageShort(p.coverage)}
                            </Link>
                          </>
                        ) : null}
                      </span>
                      <span className="flex items-center gap-3">
                        <ClaimStatusChip status={c.status} />
                        <span className="figures text-ink">{c.amount_paid ? formatMoney(c.amount_paid) : ""}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {ctx.isBoard ? (
              <Link href="/insurance/claims/new" className="inline-flex min-h-[44px] items-center text-ink underline underline-offset-2 sm:min-h-0">
                Add a past claim
              </Link>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <p className="min-w-0 flex-1 basis-[16rem] text-ink">
              {ctx.isBoard
                ? published && ownerSummary?.published_at
                  ? ownersStale ?? `Owner summary published ${shortDay(ownerSummary.published_at.slice(0, 10))}`
                  : "Owners can't see the building's insurance yet"
                : "The association's insurance facts sheet"}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/insurance/sheet" className="inline-flex min-h-[44px] items-center text-ink underline underline-offset-2 sm:min-h-0">
                Print facts sheet
              </Link>
              {ctx.isBoard ? (
                <Link href="/insurance/owner-summary" className={btnGhost}>
                  {published ? "Update the owner summary" : "Write the owner summary"}
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
