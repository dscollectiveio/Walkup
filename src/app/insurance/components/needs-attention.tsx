"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LINE_COVERAGE, LINE_LABEL } from "@/lib/insurance/coverage";
import type { Finding } from "@/lib/insurance/coverage-check";
import { longDate } from "@/lib/insurance/format";
import { plainMeaning } from "@/lib/insurance/plain-words";
import { actLinkText } from "@/lib/insurance/statute";
import { trackPremium } from "../policy-actions";
import { AgentAnswerDialog, DismissDialog, FindingCard, quotesHref } from "./finding-card";
import { Toast } from "./toast";

/**
 * The pieces of the "Needs attention" list on Your coverage: one line each, a dot, a bold sentence, muted
 * detail and the actions. "Why" opens today's explanation; "Not relevant to us" lives inside it.
 */

const btn =
  "inline-flex min-h-[44px] items-center justify-center rounded-md border border-line-strong bg-paper px-3 text-[12px] font-medium text-ink hover:bg-fill disabled:opacity-50";
const toggle =
  "inline-flex min-h-[44px] items-center gap-1 px-1 text-[12px] font-medium text-ink underline underline-offset-2 hover:text-ink-mid";
const row = "flex flex-wrap items-start gap-x-3 gap-y-1 sm:flex-nowrap";

function Dot({ tone }: { tone: "bad" | "warning" }) {
  return <span aria-hidden="true" className={`mt-[7px] inline-block h-2.5 w-2.5 shrink-0 rounded-full ${tone === "bad" ? "bg-bad" : "bg-warning"}`} />;
}

/** "Add D&O coverage." for a line with nothing on file. */
function addSentence(f: Finding): string {
  switch (f.line) {
    case "property": return "Add property coverage.";
    case "liability": return "Add general liability coverage.";
    case "do": return "Add D&O coverage.";
    case "crime": return "Add a fidelity bond.";
    default: return f.line ? `Add ${LINE_LABEL[f.line].toLowerCase()} coverage.` : f.title;
  }
}

function basisDetail(f: Finding, stateName: string): string {
  switch (f.basis) {
    case "statute": return `${stateName} law requires it.`;
    case "your_documents": return "Your declaration requires it.";
    case "your_data": return "From your own numbers.";
    default: return "Commonly carried.";
  }
}

/** "Fidelity bond limit is below…" cut to a line-friendly length for the "first two" lists. */
export function shortTitle(f: Finding): string {
  const t = f.title.replace(/[.?]+$/, "");
  return t.length > 46 ? `${t.slice(0, 44).trimEnd()}…` : t;
}

/** A required item: nothing on file that must be, or a gap in what is. */
export function RequiredRow({
  finding: f,
  stateName,
  canEdit,
  answerPolicy,
  policyLabel,
}: {
  finding: Finding;
  stateName: string;
  canEdit: boolean;
  answerPolicy: { id: string; updatedAt: string } | null;
  policyLabel: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"answer" | "dismiss" | null>(null);
  const [toast, setToast] = useState<{ message: string; stamp: number } | null>(null);
  const canAnswer = canEdit && f.answerableFields.length > 0 && !!answerPolicy;
  const askHref = `/insurance/emails/new?kind=coverage_question&finding=${encodeURIComponent(f.id)}${f.policyId ? `&policy=${f.policyId}` : ""}`;
  const saved = (ok: boolean) => {
    setDialog(null);
    if (ok) setToast({ message: "Saved. The check is updated.", stamp: Date.now() });
  };
  const sentence = f.notOnFile ? addSentence(f) : f.title;

  return (
    <li id={`attn-${f.id}`} className="scroll-mt-4 py-3">
      <div className={row}>
        <Dot tone="bad" />
        <p className="min-w-0 flex-1 basis-[14rem] text-[13px] leading-snug">
          <span className="font-bold text-ink">{sentence}</span> <span className="text-mute">{f.notOnFile ? basisDetail(f, stateName) : policyLabel}</span>
        </p>
        <div className="flex flex-wrap items-center gap-2 max-sm:pl-[22px]">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={toggle} style={{ outline: open ? "none" : undefined }}>
            <span aria-hidden="true">{open ? "⌄" : "›"}</span> Why
          </button>
          {canEdit && f.notOnFile ? (
            <>
              <Link href={`/insurance/import${f.line ? `?coverage=${LINE_COVERAGE[f.line]}` : ""}`} className={btn}>
                We have it
              </Link>
              <Link href={quotesHref(f)} className={btn}>
                Get quotes
              </Link>
            </>
          ) : null}
          {canEdit && !f.notOnFile && f.question ? (
            <Link href={askHref} className={btn}>
              Ask your agent
            </Link>
          ) : null}
        </div>
      </div>
      {open ? (
        <div className="mt-2 space-y-2 pl-[22px] text-[13px] leading-relaxed text-ink">
          {f.notOnFile ? <p className="font-medium">{f.title}</p> : null}
          {plainMeaning(f.ruleId) ? <p>{plainMeaning(f.ruleId)}</p> : null}
          <p>{f.detail}</p>
          {f.citation ? (
            <div className="space-y-1 text-[12px] text-mute">
              {f.citationNote ? <p className="text-ink">{f.citationNote}</p> : null}
              <p>
                {f.citation.actName}, {f.citation.section}
              </p>
              <p className="text-ink">&ldquo;{f.citation.quote}&rdquo;</p>
              <p>
                <a href={f.citation.url} target="_blank" rel="noopener noreferrer" className="inline-block py-2 text-ink underline underline-offset-2 sm:py-0">
                  {actLinkText(f.citation)}
                </a>
              </p>
              <p>Checked against the Act on {longDate(f.citation.verifiedOn)}</p>
            </div>
          ) : null}
          {canEdit ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {canAnswer ? (
                <button type="button" className={btn} onClick={() => setDialog("answer")}>
                  Our agent answered
                </button>
              ) : null}
              <button type="button" className={btn} onClick={() => setDialog("dismiss")}>
                Not relevant to us
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {canAnswer && answerPolicy ? <AgentAnswerDialog open={dialog === "answer"} finding={f} policy={answerPolicy} onClose={saved} /> : null}
      {canEdit ? <DismissDialog open={dialog === "dismiss"} finding={f} onClose={saved} /> : null}
      <Toast message={toast?.message ?? null} stamp={toast?.stamp} />
    </li>
  );
}

/** "Ask your agent 3 questions (a, b, +1)" with one button that drafts a single email listing them all. */
export function QuestionsRow({
  findings,
  stateName,
  canEdit,
  agent,
  policyLabels,
  answerPolicies,
}: {
  findings: Finding[];
  stateName: string;
  canEdit: boolean;
  agent: { id: string; name: string } | null;
  policyLabels: Record<string, string | null>;
  answerPolicies: Record<string, { id: string; updatedAt: string } | null>;
}) {
  const [open, setOpen] = useState(false);
  const n = findings.length;
  const first = findings.slice(0, 2).map(shortTitle).join(", ");
  const more = n > 2 ? `, +${n - 2}` : "";
  const href = `/insurance/emails/new?kind=coverage_question&findings=${findings.map((f) => encodeURIComponent(f.id)).join(",")}${agent ? `&contact=${agent.id}` : ""}`;
  return (
    <li id="attn-questions" className="scroll-mt-4 py-3">
      <div className={row}>
        <Dot tone="warning" />
        <p className="min-w-0 flex-1 basis-[14rem] text-[13px] leading-snug">
          <span className="font-bold text-ink">
            Ask your agent {n} {n === 1 ? "question" : "questions"}
          </span>{" "}
          <span className="text-mute">
            ({first}
            {more})
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2 max-sm:pl-[22px]">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={toggle} style={{ outline: open ? "none" : undefined }}>
            <span aria-hidden="true">{open ? "⌄" : "›"}</span> {open ? "Hide" : "Show"}
          </button>
          {canEdit ? (
            <Link href={href} className={btn}>
              Email {agent ? agent.name : "your agent"}
            </Link>
          ) : null}
        </div>
      </div>
      {open ? (
        <div className="mt-2 space-y-3 sm:pl-[22px]">
          {findings.map((f) => (
            <FindingCard key={f.id} finding={f} stateName={stateName} policyLabel={policyLabels[f.id] ?? null} canEdit={canEdit} answerPolicy={answerPolicies[f.id] ?? null} hideAsk />
          ))}
        </div>
      ) : null}
    </li>
  );
}

/** "Track both premiums as bills": one button for every policy not on the bills list yet, with the choice of budget line kept behind a link. */
export function TrackBillsRow({
  items,
  categories,
  defaultCategoryId,
}: {
  items: { policyId: string; label: string }[];
  categories: { id: string; name: string }[];
  defaultCategoryId: string | null;
}) {
  const router = useRouter();
  const [accountId, setAccountId] = useState(defaultCategoryId ?? "");
  const [changing, setChanging] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const n = items.length;
  const what = n === 1 ? "the premium" : n === 2 ? "both premiums" : `${n} premiums`;
  const label = n === 1 ? "Track it" : n === 2 ? "Track both" : `Track all ${n}`;
  const chosen = categories.find((c) => c.id === accountId);
  const showSelect = changing || !defaultCategoryId;

  return (
    <li className="py-3">
      <div className={row}>
        <Dot tone="warning" />
        <p className="min-w-0 flex-1 basis-[14rem] text-[13px] leading-snug">
          <span className="font-bold text-ink">Track {what} as bills.</span>{" "}
          <span className="text-mute">
            {items.map((i) => i.label).join(", ")}. They show under &ldquo;Coming up&rdquo; before they&rsquo;re due.
            {chosen && !showSelect ? ` Paid from ${chosen.name}.` : ""}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2 max-sm:pl-[22px]">
          {defaultCategoryId && !changing ? (
            <button type="button" onClick={() => setChanging(true)} className={toggle}>
              Change budget line
            </button>
          ) : null}
          <button
            type="button"
            disabled={!accountId || pending}
            className={btn}
            onClick={() =>
              start(async () => {
                setError(null);
                for (const i of items) {
                  const r = await trackPremium(i.policyId, accountId);
                  if ("error" in r) {
                    setError(`${i.label}: ${r.error}`);
                    return;
                  }
                }
                router.refresh();
              })
            }
          >
            {pending ? "Adding…" : label}
          </button>
        </div>
      </div>
      {showSelect ? (
        <div className="mt-2 pl-[22px]">
          <label htmlFor="track-budget-line" className="block text-[12px] font-medium text-ink">
            Paid from
          </label>
          <select
            id="track-budget-line"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="mt-1 min-h-[44px] rounded-lg border border-line-strong bg-paper px-3 text-[16px] text-ink sm:text-[13px]"
          >
            <option value="">Choose…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {error ? <p className="mt-2 pl-[22px] text-[12px] text-bad-text">{error}</p> : null}
    </li>
  );
}
