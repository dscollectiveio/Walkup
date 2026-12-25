import { taxFlag, vendorColumns, vendorRows, vendorSource } from "@/lib/contractors/vendor-source";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { needsInsuranceUpload, needsW9, paperworkState, monthYearShort } from "@/lib/contractors/paperwork-label";
import { Card, Restricted } from "@/components/ui";
import { ContractorFilters } from "./contractor-filters";
import { telHref } from "@/components/repairs/emergency-banner";
import { btnSecondary, linkClass } from "@/components/repairs/styles";
import { AddVendorButton } from "@/app/contractors/vendor-form";
import { DraftList, type DraftRow } from "@/app/contractors/emails-card";
import { WriteToContractor } from "@/app/contractors/write-dialog";
import { complianceFor, isUtility, usedRecently, type ComplianceItem } from "@/lib/contractors/compliance";
import { loadW9Due } from "@/lib/contractors/w9-due";
import {
  DRAFT_KIND_LABEL,
  directoryHref,
  FIND_HOME,
  hasDirectoryFilters,
  matchesQuery,
  orderDrafts,
  sortDirectory,
  type DirectoryHome,
  type DirectoryParams,
  type DirectoryRow,
} from "@/lib/contractors/directory";
import { TRADES, tradeBySlug, tradeLabel } from "@/lib/contractors/trades";
import { monthYear } from "@/lib/repairs/format";
import type { RepairsViewer } from "@/lib/repairs/page-data";
import type { Supabase } from "@/lib/repairs/server";
import { mailtoLink } from "@/lib/email/mailto";
import { safeHttpUrl } from "@/lib/security/safe-url";


type Row = DirectoryRow & {
  phone: string | null;
  email: string | null;
  website: string | null;
  archived: boolean;
  emergency: boolean;
  compliance: ComplianceItem[];
  inUse: boolean;
  insuredUntil: string | null;
  licenseNumber: string | null;
  licenseExpiresOn: string | null;
  w9OnFile: boolean;
  exempt1099: boolean;
  openProblems: number;
  utility: boolean;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * The contractor directory (repairs-spec §10.1): who you call, their
 * paperwork and how they've done, with search, filters and sort as GET
 * parameters, plus the emails waiting to be sent. Financial readers only;
 * the accountant reads, the board writes.
 */
export async function ContractorsView({
  supabase,
  viewer,
  params,
  home = FIND_HOME,
  subtitle,
}: {
  supabase: Supabase;
  viewer: RepairsViewer;
  params: DirectoryParams;
  home?: DirectoryHome;
  /** Replaces the card's usual one-line description, e.g. to say the list is narrowed to a search. */
  subtitle?: string;
}) {
  // The board and the accountant, and a property manager who reads the list (0080). The write controls below stay with the board.
  if (!viewer.staffView) return <Restricted what="contractors" />;
  const today = viewer.todayIso;
  const isBoard = viewer.isBoard;

  // A property manager reads contractors through vendors_manager: no W-9 flags, no tax identity (0081).
  const fin = viewer.canReadFinancials;
  let vendorQuery = supabase
    .from(vendorSource(fin))
    .select(
      vendorColumns(
        "id, name, status, contact_name, trades, phone, email, website_url, google_rating, google_review_count, insured_until, license_expires_on, license_number, w9_on_file, is_1099_exempt, emergency_service, archived_at, last_used_on",
        fin,
      ),
    )
    .order("name")
    .limit(1000);
  if (!params.archived) vendorQuery = vendorQuery.is("archived_at", null);

  const [vendorsRes, reviewsRes, ticketsRes, expensesRes, upkeepRes, tasksRes, draftsRes, openTicketsRes] = await Promise.all([
    vendorQuery,
    isBoard ? supabase.from("contractor_reviews").select("vendor_id, rating") : Promise.resolve({ data: [] as { vendor_id: string; rating: number }[] }),
    supabase.from("tickets").select("assigned_vendor_id, opened_on, status").not("assigned_vendor_id", "is", null),
    supabase.from("expenses").select("vendor_id, paid_on").not("vendor_id", "is", null),
    supabase.from("upkeep_log").select("vendor_id, done_on").not("vendor_id", "is", null),
    supabase.from("upkeep_tasks").select("vendor_id").eq("is_active", true).not("vendor_id", "is", null),
    isBoard
      ? supabase
          .from("contractor_messages")
          .select("id, kind, subject, body, to_email, created_at, vendors(name), tickets(reference, title)")
          .eq("status", "draft")
          .order("created_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
    isBoard
      ? supabase.from("tickets").select("id, reference, title").not("status", "in", '("resolved","closed")').order("reference", { ascending: false }).limit(100)
      : Promise.resolve({ data: [] }),
  ]);
  if (!vendorsRes.data) return <Restricted what="contractors" />;

  // Usage: last used, and "in use" (an open problem, a usual upkeep job, or used in the last year).
  const last = new Map<string, string>();
  const openWork = new Set<string>();
  const openCount = new Map<string, number>();
  const bump = (id: string | null, date: string | null) => {
    if (!id || !date) return;
    const d = date.slice(0, 10);
    if (!last.has(id) || d > last.get(id)!) last.set(id, d);
  };
  for (const t of ticketsRes.data ?? []) {
    bump(t.assigned_vendor_id as string, t.opened_on as string);
    if (t.status !== "resolved" && t.status !== "closed") {
      openWork.add(t.assigned_vendor_id as string);
      openCount.set(t.assigned_vendor_id as string, (openCount.get(t.assigned_vendor_id as string) ?? 0) + 1);
    }
  }
  for (const e of expensesRes.data ?? []) bump(e.vendor_id as string, e.paid_on as string);
  for (const u of upkeepRes.data ?? []) bump(u.vendor_id as string, u.done_on as string);
  for (const t of tasksRes.data ?? []) openWork.add(t.vendor_id as string);
  const reviews = new Map<string, { sum: number; n: number }>();
  for (const r of reviewsRes.data ?? []) {
    const cur = reviews.get(r.vendor_id as string) ?? { sum: 0, n: 0 };
    cur.sum += Number(r.rating);
    cur.n += 1;
    reviews.set(r.vendor_id as string, cur);
  }

  const w9Due = await loadW9Due(supabase, today);
  const all: Row[] = vendorRows(vendorsRes.data).map((v) => {
    const id = v.id as string;
    const trades = (v.trades as string[] | null) ?? [];
    const lastUsed = [last.get(id), (v.last_used_on as string | null) ?? undefined].filter(Boolean).sort().pop() ?? null;
    const inUse = openWork.has(id) || usedRecently(lastUsed, today);
    const r = reviews.get(id);
    const { items } = complianceFor(
      {
        insured_until: (v.insured_until as string | null) ?? null,
        license_number: (v.license_number as string | null) ?? null,
        license_expires_on: (v.license_expires_on as string | null) ?? null,
        // Not shown to a property manager, so never read as "missing".
        w9_on_file: taxFlag(v.w9_on_file, fin),
        is_1099_exempt: taxFlag(v.is_1099_exempt, fin),
        w9Due: w9Due.has(id),
        status: v.status as string,
        archived_at: (v.archived_at as string | null) ?? null,
        inUse,
        tradeNeedsLicense: trades.some((s) => tradeBySlug(s)?.licenseTypical),
        trades,
      },
      today,
    );
    return {
      id,
      name: v.name as string,
      status: v.status as Row["status"],
      contactName: str(v.contact_name),
      trades,
      lastUsed,
      boardAverage: r && r.n ? r.sum / r.n : null,
      boardCount: r?.n ?? 0,
      googleRating: v.google_rating === null || v.google_rating === undefined ? null : Number(v.google_rating),
      googleCount: (v.google_review_count as number | null) ?? null,
      phone: str(v.phone),
      email: str(v.email),
      website: str(v.website_url),
      archived: Boolean(v.archived_at),
      emergency: v.emergency_service === true,
      compliance: items,
      inUse,
      insuredUntil: (v.insured_until as string | null) ?? null,
      licenseNumber: str(v.license_number),
      licenseExpiresOn: (v.license_expires_on as string | null) ?? null,
      w9OnFile: taxFlag(v.w9_on_file, fin),
      exempt1099: fin && v.is_1099_exempt === true,
      openProblems: openCount.get(id) ?? 0,
      utility: isUtility(trades),
    };
  });

  const live = all.filter((r) => !r.archived);
  const shown = sortDirectory(
    all
      .filter((r) => (params.archived ? true : !r.archived))
      .filter((r) => params.trades.length === 0 || r.trades.some((t) => params.trades.includes(t)))
      .filter((r) => !params.status || r.status === params.status)
      .filter((r) => matchesQuery(r, params.q)),
    params.sort,
  );
  // Counted on its own: the list above leaves archived contractors out unless "Show archived" is on.
  const { count: archivedTotal } = await supabase.from(vendorSource(fin)).select("id", { count: "exact", head: true }).not("archived_at", "is", null);
  const archivedCount = archivedTotal ?? 0;

  const tradesInUse = new Set(all.flatMap((r) => r.trades));
  const mainTrades = TRADES.filter((t) => tradesInUse.has(t.slug) || params.trades.includes(t.slug));
  const moreTrades = TRADES.filter((t) => !mainTrades.includes(t));
  const filtered = hasDirectoryFilters(params);
  // The rating filter only means something once somebody has been rated.
  const anyRating = all.some((r) => r.boardCount > 0 || r.googleRating !== null);

  const drafts: DraftRow[] = orderDrafts(
    (draftsRes.data ?? []).map((d) => {
      const vendor = one(d.vendors as { name: string } | { name: string }[] | null);
      const ticket = one(d.tickets as { reference: number; title: string } | { reference: number; title: string }[] | null);
      return {
        id: d.id as string,
        kind: (d.kind as string) ?? "general",
        createdAt: d.created_at as string,
        // "[Contractor] · [problem title]", or the kind of email when it is not about a problem.
        label: `${vendor?.name ?? "A contractor"} \u00b7 ${str(ticket?.title) ?? DRAFT_KIND_LABEL[(d.kind as string) ?? "general"] ?? "Email"}`,
        to: d.to_email ? [d.to_email as string] : [],
        subject: (d.subject as string) ?? "",
        body: (d.body as string) ?? "",
      };
    }),
  );
  const writeContractors = live.filter((r) => r.status !== "do_not_use").map((r) => ({ id: r.id, name: r.name, email: r.email }));
  const openTickets = (openTicketsRes.data ?? []).map((t) => ({ id: t.id as string, reference: t.reference as number, title: t.title as string }));

  if (all.length === 0 && !params.archived) {
    return (
      <Card navy title="Your contractors">
        <div className="space-y-3 py-2">
          <p className="text-[13px] text-mute">No contractors saved yet. Add the ones you already use, or find someone for a job.</p>
          {archivedCount > 0 ? (
            <p className="text-[13px] text-mute">
              You have {archivedCount} archived {archivedCount === 1 ? "contractor" : "contractors"}.{" "}
              <Link href={directoryHref({ ...params, archived: true }, home)} className={linkClass}>
                Show archived
              </Link>
            </p>
          ) : null}
          {isBoard ? (
            <div className="flex flex-wrap gap-2">
              <AddVendorButton />
              {viewer.isAdmin ? (
                <Link href="/building/import/new?kind=contractors" className={btnSecondary}>
                  Import contractors
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="contractors-card-title" className="rounded-xl border border-line bg-paper">
        {/* On desktop everything down to the column headers stays put while the rows scroll under it. */}
        <div className="z-20 rounded-t-xl bg-paper xl:sticky xl:top-[56px]">
          <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-t-[11px] band bg-ink px-5 py-3">
            <div className="min-w-0">
              <h2 id="contractors-card-title" className="eyebrow text-paper">
                {params.archived ? "Your contractors, including archived" : "Your contractors"}
              </h2>
              <p className="mt-0.5 text-[12px] text-ondark-mute">{subtitle ?? "Who you call, their paperwork, and how they\u2019ve done."}</p>
            </div>
            {isBoard ? <AddVendorButton variant="header" /> : null}
          </header>

          {/* Search and filters: a hairline under them, no band. */}
          <div className="border-b border-line">
            <ContractorFilters
              key={directoryHref(params, home)}
              params={params}
              mainTrades={mainTrades}
              moreTrades={moreTrades}
              archivedCount={archivedCount}
              showRating={anyRating || params.status !== null}
              archivedHref={directoryHref({ ...params, archived: !params.archived }, home)}
              clearHref={filtered || params.sort !== "status" ? directoryHref({ ...params, q: "", trades: [], status: null, sort: "status", archived: false }, home) : null}
              home={home}
            />
          </div>

          {shown.length > 0 ? (
            <div aria-hidden="true" className={`${COLUMNS} hidden border-b border-line px-5 py-2 text-[12px] text-mute xl:grid`}>
              <span className="pl-6">Contractor</span>
              <span>Contact</span>
              <span>Rating</span>
              <span className="text-right">Last used</span>
              <span>Paperwork</span>
            </div>
          ) : null}
        </div>

        <div>
          {shown.length === 0 ? (
            <p className="px-5 py-4 text-[13px] text-mute">
              No contractors match.{" "}
              <Link href={directoryHref({ ...params, q: "", trades: [], status: null, archived: false }, home)} className={linkClass}>
                Clear the search or filters.
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((r) => (
                <ContractorRow key={r.id} r={r} isBoard={isBoard} todayIso={today} />
              ))}
            </ul>
          )}
        </div>
      </section>

      {isBoard ? (
        <section id="emails" className="scroll-mt-4">
          <Card navy title={`Emails waiting to be sent \u00b7 ${drafts.length}`}>
            {drafts.length > 0 ? <DraftList drafts={drafts} /> : <p className="text-[13px] text-mute">Nothing waiting.</p>}
            <div className="mt-3">
              <WriteToContractor contractors={writeContractors} tickets={openTickets} variant="link" label="+ Write to a contractor" />
            </div>
          </Card>
        </section>
      ) : null}
    </div>
  );
}

/** The contractors table's columns, desktop only. Below that each row stacks into one card. */
const COLUMNS = "xl:grid xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_8.5rem_6.5rem_11rem] xl:items-start xl:gap-x-4";

const BADGE_FACT = "text-mute";

function ContractorRow({ r, isBoard, todayIso }: { r: Row; isBoard: boolean; todayIso: string }) {
  const worst = r.compliance[0];
  const paper = paperworkState({ utility: r.utility, worst, insuredUntil: r.insuredUntil, licenseExpiresOn: r.licenseExpiresOn });
  const kinds = r.trades.filter((t) => t !== "other").map(tradeLabel);
  const sub = [
    kinds.length ? kinds.join(", ") : null,
    r.status === "preferred" ? "Preferred" : r.status === "do_not_use" ? "Do not use" : null,
    r.archived ? "Archived" : null,
  ].filter(Boolean) as string[];
  const hasBoard = isBoard && r.boardCount > 0 && r.boardAverage !== null;
  const hasRating = hasBoard || r.googleRating !== null;
  const mailOk = r.email ? mailtoLink(r.email) : null;
  const lapsed = (d: string | null) => d !== null && d < todayIso;
  const showW9 = isBoard && !r.utility && needsW9(r.compliance) && r.status !== "do_not_use" && !r.archived;
  const showInsurance = isBoard && !r.utility && needsInsuranceUpload(r.compliance) && !r.archived;
  const facts = [
    <span key="ins">
      <span className={BADGE_FACT}>Insurance</span>{" "}
      <span className={lapsed(r.insuredUntil) ? "font-medium text-bad-text" : "text-ink"}>
        {r.insuredUntil ? `${lapsed(r.insuredUntil) ? "ended" : "through"} ${monthYearShort(r.insuredUntil)}` : "none on file"}
      </span>
    </span>,
    <span key="lic">
      <span className={BADGE_FACT}>License</span>{" "}
      <span className={lapsed(r.licenseExpiresOn) ? "font-medium text-bad-text" : "text-ink"}>{r.licenseNumber ?? "none on file"}</span>
    </span>,
    <span key="em">
      <span className={BADGE_FACT}>Emergency calls</span> <span className="text-ink">{r.emergency ? "yes" : "not noted"}</span>
    </span>,
    r.openProblems > 0 ? (
      <Link key="op" href={`/contractors/${r.id}#problems`} className="text-ink underline underline-offset-2">
        {r.openProblems} open {r.openProblems === 1 ? "problem" : "problems"}
      </Link>
    ) : (
      <span key="op">
        <span className={BADGE_FACT}>Open problems</span> <span className="text-ink">none</span>
      </span>
    ),
  ];

  return (
    <li>
      <details className="group">
        <summary className="block cursor-pointer list-none px-5 py-3 hover:bg-bone [&::-webkit-details-marker]:hidden">
          <div className={`flex flex-col gap-2 ${COLUMNS}`}>
            {/* Contractor: the chevron and name toggle the row; one muted line under it. */}
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <ChevronRight
                  role="img"
                  aria-label={`Show details for ${r.name}`}
                  size={14}
                  strokeWidth={2.2}
                  className="relative top-[2px] shrink-0 text-mute transition-transform group-open:rotate-90"
                />
                <span className="min-w-0 text-[15px] font-medium text-ink">{r.name}</span>
              </div>
              {sub.length > 0 ? <p className={`pl-[22px] text-[13px] ${r.status === "do_not_use" ? "text-bad-text" : "text-mute"}`}>{sub.join(" \u00b7 ")}</p> : null}
            </div>

            {/* Contact: the person, then phone and Email. */}
            <div className="min-w-0 pl-[22px] text-[13px] xl:pl-0">
              {r.contactName ? <div className="truncate text-ink">{r.contactName}</div> : null}
              {r.phone || mailOk ? (
                <div className="text-mute">
                  {r.phone ? (
                    <a href={telHref(r.phone)} className="inline-flex min-h-[44px] items-center text-ink underline-offset-2 hover:underline xl:min-h-0">
                      {r.phone}
                    </a>
                  ) : null}
                  {r.phone && mailOk ? " \u00b7 " : null}
                  {mailOk ? (
                    <a href={mailOk} title={r.email ?? undefined} className="inline-flex min-h-[44px] items-center text-ink underline-offset-2 hover:underline xl:min-h-0">
                      Email
                    </a>
                  ) : null}
                </div>
              ) : !r.contactName ? (
                <span className="text-mute">No phone or email</span>
              ) : null}
            </div>

            {/* Rating */}
            <div className={`pl-[22px] text-[13px] text-mute max-xl:order-4 xl:pl-0 ${hasRating ? "" : "max-xl:hidden"}`}>
              {hasRating ? (
                <>
                  {hasBoard ? (
                    <div>
                      Your board {r.boardAverage!.toFixed(1)} ({r.boardCount})
                    </div>
                  ) : null}
                  {r.googleRating !== null ? (
                    <div>
                      Google {r.googleRating.toFixed(1)}
                      {r.googleCount !== null ? ` (${r.googleCount.toLocaleString("en-US")})` : ""}
                    </div>
                  ) : null}
                </>
              ) : (
                <span aria-label="No rating">{"\u2014"}</span>
              )}
            </div>

            {/* Last used */}
            <div className="pl-[22px] text-[13px] text-mute max-xl:order-5 xl:pl-0 xl:text-right">
              {r.lastUsed ? <span className="xl:hidden">Last used </span> : null}
              {r.lastUsed ? monthYear(r.lastUsed) : "Not used yet"}
            </div>

            {/* Paperwork: a small dot and a few words. */}
            <div className="pl-[22px] text-[13px] max-xl:order-3 xl:pl-0">
              {paper.kind === "none-needed" ? (
                <span className="text-mute">Not needed</span>
              ) : (
                <span className={`inline-flex items-center gap-2 ${paper.kind === "ok" ? "text-good-text" : "text-warning-text"}`}>
                  <span aria-hidden="true" className={`h-[7px] w-[7px] shrink-0 rounded-full ${paper.kind === "ok" ? "bg-good" : "bg-brass"}`} />
                  {paper.text}
                </span>
              )}
            </div>
          </div>
        </summary>

        {/* One full-width row under the contractor: a line of facts, then what to do about them. */}
        <div className="bg-bone px-5 py-3 pl-[42px] text-[13px]">
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            {facts.map((f, i) => (
              <span key={i} className="inline-flex items-baseline gap-2">
                {i > 0 ? <span aria-hidden="true" className="text-mute">{"\u00b7"}</span> : null}
                {f}
              </span>
            ))}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            {showW9 ? (
              <WriteToContractor
                contractors={[{ id: r.id, name: r.name, email: r.email }]}
                tickets={[]}
                vendorId={r.id}
                preset={{ kind: "w9_request" }}
                label="Request W-9"
                variant="secondary"
              />
            ) : null}
            {showInsurance ? (
              <Link href={`/contractors/${r.id}#documents`} className={btnSecondary}>
                Upload insurance
              </Link>
            ) : null}
            {r.website ? (
              <a href={safeHttpUrl(r.website) ?? undefined} target="_blank" rel="noopener noreferrer" className="text-ink underline underline-offset-2">
                Website
              </a>
            ) : null}
            <Link href={`/contractors/${r.id}`} className="font-medium text-ink underline underline-offset-2">
              Open {isBoard ? "full profile" : "their profile"}
            </Link>
          </div>
        </div>
      </details>
    </li>
  );
}
