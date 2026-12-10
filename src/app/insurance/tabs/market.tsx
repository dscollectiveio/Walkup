import Link from "next/link";
import { aiRunStatus, type AiRunState } from "@/lib/ai/jobs";
import { remainingLine } from "@/lib/ai/kinds";
import { aiUsageToday } from "@/lib/ai/usage";
import { FoundOnWeb } from "@/components/ai/found-on-web";
import { Card, Empty } from "@/components/ui";
import { longDate } from "@/lib/dates";
import { coverageShort } from "@/lib/insurance/coverage";
import type { runCoverageCheck } from "@/lib/insurance/coverage-check";
import { formatPhone, telHref } from "@/lib/insurance/format";
import { MARKET_COPY } from "@/lib/insurance/market";
import { stateNameFor, type VerifiedAgency, type VerifiedInsurer } from "@/lib/insurance/market-verify";
import { addressMissingCopy, adminNames, type InsuranceContext, type PolicyWithStatus, type Supabase } from "@/lib/insurance/queries";
import { LOOKUPS } from "@/lib/insurance/statute";
import { btnPrimary, linkClass } from "../components/styles";
import { CONTACT_KIND_LABEL, contactSourceBadge, hostOf } from "../quote-helpers";
import { loadContacts, loadRequestFlow, requestCoverages, type ContactRow } from "../quotes-data";
import { AddContactButton, FoundButtons, MarketSearch, PartnerButtons } from "./market-parts";
import { RequestFlow } from "./request-flow";
import { SentSection, isUuid, type QuotesSearch } from "./sent";
import { mailtoLink } from "@/lib/email/mailto";
import { safeHttpUrl } from "@/lib/security/safe-url";

/**
 * Get quotes (insurance-spec §9.6, §9.7; brief decisions 1 and 3 to 5): what you'd ask for, your contacts,
 * agencies and insurers found for this building (each with the pages it was found on, never ranked and
 * never endorsed), then every request, quote and email sent. `?new=1` opens the request flow at the top.
 */

type Check = ReturnType<typeof runCoverageCheck>;

interface ResearchRow {
  kind: "agencies" | "insurers";
  items: unknown[];
  sources: { url: string; title: string | null }[];
  fetched_at: string | null;
  ai_state: AiRunState;
  ai_started_at: string | null;
  ai_error: string | null;
}

const chipClass = "rounded-full bg-fill px-2.5 py-0.5 text-[11px] text-ink";
const small = "inline-flex min-h-[44px] items-center justify-center rounded-md border border-line-strong bg-paper px-3 text-[12px] font-medium text-ink hover:bg-fill";
const DAY_MS = 86_400_000;

/** A search finished within the last 24 hours ("Searched today" instead of "Search again"). */
function withinADay(iso: string | null): boolean {
  return iso !== null && Date.now() - Date.parse(iso) < DAY_MS;
}

function SourceLinks({ urls }: { urls: string[] }) {
  const shown = urls.slice(0, 3);
  if (shown.length === 0) return null;
  return (
    <p className="text-[12px] text-mute">
      Sources:{" "}
      {shown.map((u, i) => (
        <span key={u}>
          {i > 0 ? ", " : ""}
          <a href={u} target="_blank" rel="noopener noreferrer nofollow" className="inline-block py-2 text-ink underline underline-offset-2 sm:py-0">
            {i + 1}. {hostOf(u)}
          </a>
        </span>
      ))}
    </p>
  );
}

function About({ text, source }: { text: string | null; source: string | null }) {
  if (!text) return null;
  return (
    <figure className="text-[13px]">
      <blockquote className="text-ink">&ldquo;{text}&rdquo;</blockquote>
      {source ? <figcaption className="mt-0.5 text-[12px] text-mute">From {hostOf(source)}</figcaption> : null}
    </figure>
  );
}

function NameLink({ name, website: rawWebsite }: { name: string; website: string | null }) {
  const website = safeHttpUrl(rawWebsite);
  return website ? (
    <a href={website} target="_blank" rel="noopener noreferrer" className="inline-block py-2.5 font-medium text-ink underline underline-offset-2 sm:py-0">
      {name}
    </a>
  ) : (
    <span className="font-medium text-ink">{name}</span>
  );
}

/** "Find an agent" page among an insurer's sources, else its website. */
function findAgentHref(i: VerifiedInsurer): string | null {
  const page = i.sourceUrls.find((u) => /agent/i.test(u));
  return page ?? i.website;
}

export async function MarketTab({
  supabase,
  ctx,
  policies,
  check,
  aiOn,
  sp,
}: {
  supabase: Supabase;
  ctx: InsuranceContext;
  policies: PolicyWithStatus[];
  check: Check;
  aiOn: boolean;
  sp: QuotesSearch;
}) {
  const assoc = ctx.association;
  const contacts = await loadContacts(supabase, assoc.id);

  if (!ctx.isBoard) {
    return (
      <div className="space-y-6">
        <Card navy title="Get quotes">
          <p className="text-[13px] text-ink">{MARKET_COPY.boardOnly}</p>
        </Card>
        <ContactsCard contacts={contacts} todayIso={ctx.todayIso} canEdit={false} />
        <SentSection supabase={supabase} ctx={ctx} policies={policies} aiOn={aiOn} sp={sp} />
      </div>
    );
  }

  const stateCode = (assoc.state_code ?? "").toUpperCase();
  const stateName = stateCode ? stateNameFor(stateCode) : "your state";
  const city = assoc.city?.trim() || null;
  const illinois = stateCode === "IL";
  const addressMissing = !city || !stateCode;

  const showFlow = sp.new === "1";
  const contactParam = (sp.contact ?? "").split(",").filter(isUuid);
  const [research, partners, usage, admins, flow] = await Promise.all([
    supabase
      .from("insurance_market_research")
      .select("kind, items, sources, fetched_at, ai_state, ai_started_at, ai_error")
      .eq("association_id", assoc.id),
    stateCode
      ? supabase.from("insurance_partners").select("id, name, contact_email, phone, states_served").eq("active", true).contains("states_served", [stateCode])
      : Promise.resolve({ data: [] }),
    aiOn ? aiUsageToday(supabase, assoc.id) : Promise.resolve(null),
    addressMissing ? adminNames(supabase, assoc.id) : Promise.resolve(""),
    showFlow ? loadRequestFlow(supabase, ctx, policies, check) : Promise.resolve(null),
  ]);
  const rows = (research.data ?? []) as unknown as ResearchRow[];
  const byKind = (k: ResearchRow["kind"]) => rows.find((r) => r.kind === k) ?? null;
  const left = usage ? usage.insurance_market.limit - usage.insurance_market.used : null;
  const remaining = left === null ? null : remainingLine("insurance_market", left);
  const savedByKey = new Map(contacts.filter((c) => c.found_key).map((c) => [c.found_key as string, c.id]));
  const savedByPartner = new Map(contacts.filter((c) => c.partner_id).map((c) => [c.partner_id as string, c.id]));

  const wanted = requestCoverages(policies, check);
  const partnerRows = (partners.data ?? []) as { id: string; name: string; contact_email: string; phone: string | null }[];

  const searchCard = (kind: "agencies" | "insurers") => {
    const row = byKind(kind);
    const status = row ? aiRunStatus(row.ai_state, row.ai_started_at) : "idle";
    const running = status === "running";
    const fetchedAt = row?.fetched_at ?? null;
    const items = (row?.items ?? []) as (VerifiedAgency | VerifiedInsurer)[];
    const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name));
    const searchedToday = withinADay(fetchedAt);
    // A failed, stalled or empty search is one muted line, "No results yet · Search again".
    const failedOrEmpty = !running && (status === "failed" || status === "stalled" || (fetchedAt !== null && items.length === 0));
    const noun = kind === "agencies" ? (items.length === 1 ? "agency" : "agencies") : items.length === 1 ? "insurer" : "insurers";
    const title = kind === "agencies" ? `Agencies near ${city ?? "your building"}` : `Insurers that write condo associations in ${stateName}`;

    let state: React.ReactNode = null;
    if (addressMissing) {
      state = <p className="text-[13px] text-ink">{addressMissingCopy(ctx.isAdmin, admins)}</p>;
    } else if (!aiOn) {
      state = <p className="text-[13px] text-ink">{MARKET_COPY.notConfigured}</p>;
    } else {
      state = (
        <div className="space-y-3">
          {!fetchedAt && !running ? (
            <p className="text-[13px] text-ink">
              {kind === "agencies"
                ? `Walkup can search the web for independent agencies near ${city} that insure condo associations.`
                : `Walkup can search the web for insurers that write condo associations in ${stateName}.`}{" "}
              It sends only your city, ZIP, unit count, stories, year built, construction type and the coverage you carry.
            </p>
          ) : null}
          {fetchedAt && !running && !failedOrEmpty ? (
            <p className="text-[13px] text-ink">
              Found {items.length} {noun} on {longDate(fetchedAt)}.
            </p>
          ) : null}
          <MarketSearch
            kind={kind}
            label={kind === "agencies" ? "Search for agencies" : "Search for insurers"}
            againLabel="Search again"
            hasResults={fetchedAt !== null}
            running={running}
            startedAt={row?.ai_started_at ?? null}
            searchedToday={searchedToday && status !== "failed" && status !== "stalled"}
            remaining={null}
            disabled={left !== null && left <= 0}
            noResults={failedOrEmpty}
          />
          {running ? (
            <div className="grid gap-3" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-lg bg-fill motion-reduce:animate-none" />
              ))}
            </div>
          ) : null}
        </div>
      );
    }

    const list =
      fetchedAt && !addressMissing ? (
        sorted.length === 0 ? null : (
          <div className={`space-y-3 ${running ? "opacity-60" : ""}`}>
            {kind === "agencies" ? (
              <ul className="divide-y divide-line">
                {(sorted as VerifiedAgency[]).map((a) => (
                  <AgencyCard key={a.key} a={a} fetchedAt={fetchedAt} illinois={illinois} saved={savedByKey.get(a.key) ?? null} />
                ))}
              </ul>
            ) : (
              <InsurerList items={sorted as VerifiedInsurer[]} fetchedAt={fetchedAt} stateName={stateName} savedByKey={savedByKey} />
            )}
            <FoundOnWeb sources={row?.sources ?? []} fetchedAt={fetchedAt} scope="list" />
          </div>
        )
      ) : null;

    return (
      <Card navy title={title} hint={kind === "agencies" ? "Listed A to Z, never ranked or endorsed." : undefined}>
        <div className="space-y-4">
          {state}
          {list}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      {flow ? <RequestFlow data={flow} preselectContacts={contactParam} preselectCoverage={sp.coverage ?? null} /> : null}

      <Card navy title="What you'd ask for">
        <div className="space-y-3">
          {wanted.length === 0 ? (
            <p className="text-[13px] text-mute">No policies are recorded yet. You can still ask for quotes and choose the coverage.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {wanted.map((w) => (
                <span key={w.coverage} className={chipClass}>
                  {coverageShort(w.coverage)}
                  {w.fromCheck ? " · from Needs attention" : ""}
                </span>
              ))}
            </div>
          )}
          <Link href="/insurance?view=market&new=1" className={btnPrimary}>
            Ask for quotes
          </Link>
          <p className="text-[12px] text-mute">Fills in your building&rsquo;s facts, the coverages above and each renewal date. You choose who gets it.</p>
        </div>
      </Card>

      <ContactsCard contacts={contacts} todayIso={ctx.todayIso} canEdit />

      {searchCard("agencies")}
      {searchCard("insurers")}

      {partnerRows.length > 0 ? (
        <Card navy title="Listed with Walkup" hint={`Brokers who asked to be listed for associations in ${stateName}. Listing isn't an endorsement.`}>
          <ul className="divide-y divide-line">
            {partnerRows.map((p) => {
              const tel = p.phone ? telHref(p.phone) : null;
              return (
                <li key={p.id} className="space-y-2 py-3 text-[13px]">
                  <div className="font-medium text-ink">{p.name}</div>
                  <div className="flex flex-wrap gap-x-3 text-mute">
                    {p.phone ? (tel ? <a href={tel} className="inline-flex min-h-[44px] items-center underline underline-offset-2 sm:min-h-0">{formatPhone(p.phone)}</a> : <span>{p.phone}</span>) : null}
                    <a href={mailtoLink(p.contact_email)} className="inline-flex min-h-[44px] items-center break-all underline underline-offset-2 sm:min-h-0">
                      {p.contact_email}
                    </a>
                  </div>
                  <PartnerButtons partnerId={p.id} name={p.name} savedContactId={savedByPartner.get(p.id) ?? null} />
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <SentSection supabase={supabase} ctx={ctx} policies={policies} aiOn={aiOn} sp={sp} />

      {remaining ? <p className="text-[12px] text-mute">{remaining}</p> : null}
    </div>
  );
}

function ContactsCard({ contacts, todayIso, canEdit }: { contacts: ContactRow[]; todayIso: string; canEdit: boolean }) {
  return (
    <Card navy title="Your contacts">
      <div className="space-y-3">
        {contacts.length === 0 ? (
          <Empty>No contacts yet. Save one from the results below, or add your agent.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {contacts.map((c) => (
              <li key={c.id} className="space-y-2 py-3 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/insurance/contacts/${c.id}`} className="inline-flex min-h-[44px] items-center font-medium text-ink underline-offset-2 hover:underline sm:min-h-0">
                    {c.name}
                  </Link>
                  {c.is_current_agent ? <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] text-paper">Your agent</span> : null}
                  <span className="text-[12px] text-mute">{contactSourceBadge(c.source, c.found_at, todayIso)}</span>
                </div>
                <div className="text-mute">
                  {[CONTACT_KIND_LABEL[c.kind] ?? "Contact", [c.city, c.state_code].filter(Boolean).join(", ") || null].filter(Boolean).join(" · ")}
                </div>
                {c.lines.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {c.lines.map((l) => (
                      <span key={l} className={chipClass}>
                        {coverageShort(l)}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {canEdit && c.email ? (
                    <>
                      <Link href={`/insurance?view=market&new=1&contact=${c.id}`} className={small}>
                        Ask for a quote
                      </Link>
                      <Link href={`/insurance/emails/new?kind=other&contact=${c.id}`} className={small}>
                        Write
                      </Link>
                    </>
                  ) : null}
                  <Link href={`/insurance/contacts/${c.id}`} className={small} aria-label={`Open ${c.name}`}>
                    Open
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
        {canEdit ? <AddContactButton /> : null}
      </div>
    </Card>
  );
}

function AgencyCard({ a, fetchedAt, illinois, saved }: { a: VerifiedAgency; fetchedAt: string; illinois: boolean; saved: string | null }) {
  const tel = a.phone ? telHref(a.phone) : null;
  const where = [a.city, a.state].filter(Boolean).join(", ");
  const chips = [
    a.worksWithAssociations ? "Condo or community associations" : null,
    a.independent ? "Independent agency" : null,
    ...a.lines.map(coverageShort),
  ].filter((x): x is string => x !== null);
  return (
    <li className="space-y-2 py-4 text-[13px]">
      <div>
        <NameLink name={a.name} website={a.website} />
        {where ? <span className="text-mute"> · {where}</span> : null}
      </div>
      {chips.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] text-mute">Their pages mention:</span>
          {chips.map((c) => (
            <span key={c} className={chipClass}>
              {c}
            </span>
          ))}
        </div>
      ) : null}
      <About text={a.about} source={a.aboutSource} />
      {a.phone || a.email ? (
        <div className="flex flex-wrap gap-x-3">
          {a.phone ? (tel ? <a href={tel} className="figures inline-flex min-h-[44px] items-center text-ink underline underline-offset-2 sm:min-h-0">{a.phone}</a> : <span>{a.phone}</span>) : null}
          {a.email ? (
            <a href={mailtoLink(a.email)} className="inline-flex min-h-[44px] items-center break-all text-ink underline underline-offset-2 sm:min-h-0">
              {a.email}
            </a>
          ) : null}
        </div>
      ) : (
        <p className="text-mute">Contact details: see their website</p>
      )}
      <SourceLinks urls={a.sourceUrls} />
      {illinois ? (
        <a href={LOOKUPS.IL_DOI_AGENT_LOOKUP.url} target="_blank" rel="noopener noreferrer" className={`${linkClass} text-[12px]`}>
          {LOOKUPS.IL_DOI_AGENT_LOOKUP.label}
        </a>
      ) : null}
      <FoundButtons kind="agencies" fetchedAt={fetchedAt} itemKey={a.key} name={a.name} savedContactId={saved} askForQuote />
    </li>
  );
}

function InsurerList({
  items,
  fetchedAt,
  stateName,
  savedByKey,
}: {
  items: VerifiedInsurer[];
  fetchedAt: string;
  stateName: string;
  savedByKey: Map<string, string>;
}) {
  const writes = items.filter((i) => i.writesAssociations);
  const others = items.filter((i) => !i.writesAssociations);
  const card = (i: VerifiedInsurer) => {
    const chips = [
      i.writesAssociations ? "Condo or community associations" : null,
      i.writesInState ? stateName : null,
      ...i.lines.map(coverageShort),
    ].filter((x): x is string => x !== null);
    const agentHref = findAgentHref(i);
    return (
      <li key={i.key} className="space-y-2 py-4 text-[13px]">
        <NameLink name={i.name} website={i.website} />
        {chips.length ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-mute">Their pages mention:</span>
            {chips.map((c) => (
              <span key={c} className={chipClass}>
                {c}
              </span>
            ))}
          </div>
        ) : null}
        {i.verified.rating && i.amBestRating && i.amBestSourceUrl ? (
          <p className="text-ink">
            AM Best rating: {i.amBestRating}, per{" "}
            <a href={safeHttpUrl(i.amBestSourceUrl) ?? undefined} target="_blank" rel="noopener noreferrer nofollow" className="inline-block py-2 underline underline-offset-2 sm:py-0">
              {hostOf(i.amBestSourceUrl)}
            </a>
          </p>
        ) : null}
        <About text={i.about} source={i.aboutSource} />
        <SourceLinks urls={i.sourceUrls} />
        <a href={LOOKUPS.NAIC_CIS.url} target="_blank" rel="noopener noreferrer" className={`${linkClass} text-[12px]`}>
          {LOOKUPS.NAIC_CIS.label}
        </a>
        <FoundButtons
          kind="insurers"
          fetchedAt={fetchedAt}
          itemKey={i.key}
          name={i.name}
          savedContactId={savedByKey.get(i.key) ?? null}
          askForQuote={false}
          extra={
            agentHref ? (
              <a href={agentHref} target="_blank" rel="noopener noreferrer" className={small}>
                Find an agent for this insurer
              </a>
            ) : null
          }
        />
      </li>
    );
  };
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-line">{writes.map(card)}</ul>
      {others.length ? (
        <details>
          <summary className="flex min-h-[44px] cursor-pointer items-center text-[13px] font-medium text-ink">
            Pages Walkup read don&rsquo;t mention associations ({others.length})
          </summary>
          <ul className="divide-y divide-line">{others.map(card)}</ul>
        </details>
      ) : null}
      <p className="text-[12px] text-mute">Insurers usually sell through agents. Ask an agency above whether it can quote with an insurer you&rsquo;re interested in.</p>
    </div>
  );
}
