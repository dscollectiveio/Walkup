# Audit: Insurance (2026-11-13)

Scope: /insurance (Your coverage, Get quotes), the request-quotes flow, building facts, policy detail. Roles: board (verified live), accountant and owner (code read only). Method: code read plus live app on dev data, desktop and 380px.

## Verdict
The page just got much simpler and the layout is sound: one table, one attention list, no sideways scroll at 380px. The remaining problem is language, not layout. A neighbor with no insurance background still meets about 15 insider terms with no explanation, and several labels still use names that no longer exist ("Coverage check", "Marketplace"). The biggest opportunity is to make each attention item say what it means and what to do in plain words, so the board never has to guess.

## Do first
1. **Explain every insurance term in one plain line** (M, legal text: yes). Terms such as "special form", "Coverage B and C", "ordinance or law", "waiver of subrogation", "additional insureds", "per occurrence", "D&O", "fidelity bond", "replacement cost", "bare walls", "all-in", "valuation" appear with no explanation. Add a one-line "What this means" to the opened Why panel and to each question in the agent email. Keep it as data next to each rule so it cannot drift. Never invent: only text a person wrote.
2. **Fix stale names** (S). The facts page says "Coverage check" (back link and "Back to the coverage check" button); contact page and request flow say "Marketplace"; the home reminders say "Open the Marketplace". Rename to "Insurance" and "Get quotes".
3. **Make agent questions one list** (M). Four questions sit in "Ask your agent 4 questions" and three more (waiver of subrogation, water damage deductible, umbrella) sit in "Good to know", yet all seven are questions for the agent. The email covers only four. Merge into one list ordered by importance, let the email include all, and show the reason beside each.
4. **Show missing limits as missing** (S). The master policy has no limit or deductible recorded ("No limits or deductibles are recorded" on the policy page), but the coverage table shows nothing, which reads as fine. Show a muted "Limit not recorded" and count it as a question.
5. **Remove duplicate buttons inside the questions list** (S). Opening "Ask your agent 4 questions" shows an "Ask your agent" button on every question plus the one email button above them. Keep the single email button; keep "Our agent answered" and "Not relevant to us" per question.
6. **Give Needs attention the navy header** (S). It is the most important block but has the weakest header (a small gray eyebrow), while four less important cards have navy bands. Use the same band as the other cards.
7. **Plain labels in the table and cost card** (S). "2 questions" should say what to do: "2 to ask your agent". "30.6% of assessments" should say "30.6% of what owners pay in dues". Year-by-year "Quotes" should read "Quotes compared" with a one-line note.
8. **One disclaimer in the quote flow** (S). While Ask for quotes is open, its own disclaimer and the page footer disclaimer both show.

## Since the last audit
First audit of this scope. Earlier work (the 2026-11-13 simplification) is the baseline: two tabs, one coverage table, one attention list.

## Feature and fact inventory
Capabilities (all Keep unless noted):
- Coverage table: 4 main lines plus 7 optional, per-line status, add a policy (import or by hand), policy documents preview, starting soon, ended or replaced, archived (board).
- Needs attention: required items (We have it, Get quotes, Why, Not relevant to us, Our agent answered), agent questions (one email, Show, per-question actions), building questions (Answer on Building), track premiums as bills (Track both, Change budget line), Good to know, Dismissed with Restore.
- Cost: yearly premium, per unit a month, share of assessments, change at last renewal, year-by-year with quotes compared and "switched from" notes.
- Agent, claims and owners: ask for a certificate, report a claim, add a past claim, claims list, claims phone, owner summary, print facts sheet.
- Get quotes: what you'd ask for, ask for quotes flow, contacts (added, deduped), agency and insurer search (daily limit), listed partners, quote requests, quotes received and compare, emails, drafts.
- Banners: finished reads, owner requests, stale owner summary, duplicate premium bills, lapsed policy, renewal saved, renewal within 90 days.
- Owner view: published summary and proof-of-insurance requests (code read only).

Facts and sources: premiums (typed or read from declarations), limits (read or typed), renewal dates, building facts (typed, some guessed from upkeep list), budget line (budget view), claims (typed).

Facts shown twice: none on the main page now. Duplicate: disclaimer inside the quote flow; "Get quotes" appears as a banner button and per attention item (intended, different jobs).

Disagreements: Insurance premiums $5,140 match the Budget "Insurance" line $5,140. Budget "Insurance spent" shows $8,360 because the ledger holds the real $4,180 premium plus four [DEMO] West Bend entries of $1,045. This is seed data, not a page bug; it is not shown on the Insurance page.

## Novice walkthrough
Task: "Is our building properly insured, and what do I do about it?"
- Top banner and table answer the first half in five seconds. Good.
- Stuck at "2 questions" on Building and property: unclear if that is bad.
- Stuck at "Check that the master policy is special form": no meaning given.
- Stuck at "Answer 7 building questions": unclear why Walkup needs them; the first two examples are "Estimated cost to rebuild" and "garden units".
- Mistake risk: choosing "Not relevant to us" on a legal requirement, because the reason field is free text with no warning that a statute applies.
- Next treasurer: would not know why items were dismissed unless they open Dismissed; the reason is shown there, good.

## Plain-language fixes
- "Check that the master policy is special form." -> "Ask whether the building policy covers all causes of loss, not only a short list. This is called 'special form'."
- "Confirm ordinance or law Coverage B and C." -> "Ask whether the policy pays to rebuild to current building code after a loss."
- "Check the waiver of subrogation." -> "Ask whether the insurer promises not to sue owners or the board to recover what it paid."
- "Check that unit owners are additional insureds" -> "Ask whether owners are covered for claims about shared parts of the building."
- "2 questions" -> "2 to ask your agent"
- "Nothing needs attention." keep.
- "Answer on Building" -> "Answer 7 quick questions" (it opens a short form, not the Building page).
- "Quotes got" -> "Quotes compared"
- "Both policies renew ..." keep.

## Data checks
Verified: premium total equals budget line; renewal days (63) match Jan 15, 2027; contact dedupe merged the two Halsted entries; no sideways scroll at 380px on Your coverage, Get quotes and the quote flow.
Could not verify: accountant and owner views live; sending or email delivery; a real policy import.

## Cut, merge, or hide
- Per-question "Ask your agent" buttons inside the questions list -> removed; the single email button covers them. Nothing lost.
- "Good to know" -> merge into the one agent-question list (item 3); informational-only items stay under a collapsed note.
- Disclaimer inside the quote flow -> remove; page footer carries it.

## Design and brand
- Needs attention lacks the navy band the design system assigns to page-level cards (item 6).
- Dots use brick for required and gold for questions, correct meaning. Keep.
- Table, cost grid and attention rows share spacing; consistent.

## Accessibility and mobile
- Stacked rows at 380px work. Dots plus words carry status, so color is not the only signal.
- Tap targets are 44px on action buttons; the small "Why" and "Show" toggles are text links at 44px height, fine.
- Hydration error found on /repairs/find (a summary inside a paragraph). Outside this scope; worth a separate fix.

## Role differences
Board sees all actions. Accountant sees the same rows read-only (code). Owner sees only the published summary and the proof request card (code). Not verified live.

## Later, not now
- A short "How insurance works for an HOA" explainer page linked from the header.
- Importing past premiums to fill the year-by-year table automatically.
- Showing what Walkup can and cannot check, per state, once other states are added.

## What is working
- One coverage table with a single status per line.
- The "Why" panels with the statute quote and date checked build real trust.
- The facts form gives a plain reason under each question and "Not sure" as an honest answer.

## Could not verify
Owner and accountant views; email sending; policy import with a live document read.

## Claude Code prompts
Run Prompt 1 first; Prompt 2 is independent.

### Prompt 1: wording and stale names
```
Plain-language pass on the Insurance page and its sub-pages

Context: A first-time board member meets insurance jargon with no explanation, and some labels use names that no longer exist ("Coverage check", "Marketplace").

CHANGES
1. For each coverage-check rule (src/lib/insurance/coverage-check.ts) add a one-line plain "What this means" shown first in the opened Why panel (components/needs-attention.tsx, finding-card.tsx) and above each question in the agent email list. Use only the wording below; do not invent any other facts.
   - special form -> "Ask whether the building policy covers all causes of loss, not only a short list."
   - ordinance or law B and C -> "Ask whether the policy pays to rebuild to current building code after a loss."
   - waiver of subrogation -> "Ask whether the insurer promises not to sue owners or the board to recover what it paid."
   - additional insureds -> "Ask whether owners are covered for claims about shared parts of the building."
2. Rename stale labels: facts page back link and button "Coverage check" / "Back to the coverage check" -> "Insurance" / "Back to Insurance"; "Marketplace" -> "Get quotes" in the contact page back link, request flow messages, and src/lib/home/finished-runs.ts ("Open the Marketplace" -> "Open Get quotes").
3. Copy changes:
   - "2 questions" -> "2 to ask your agent" (coverage table status)
   - "Answer on Building" -> "Answer 7 quick questions" (use the real count)
   - "% of assessments" -> "% of what owners pay in dues"
   - "Quotes got" / "Quotes" -> "Quotes compared" in the year-by-year table, with a one-line note: "Quotes you looked at before this renewal."
4. Remove the disclaimer inside the Ask for quotes flow; the page footer carries the one disclaimer.

GUARDRAILS
- Keep every capability; only wording and labels change.
- Don't change the coverage check rules or other pages.
- Use existing CSS variables and design tokens.
- Never fabricate data.
- No commits or production migrations until told.

WHEN DONE, CHECK
- Screenshot Your coverage (Why open, questions open) and the facts page
- Nothing scrolls sideways at 380px
- Each fact still appears once
- List every file changed
```

### Prompt 2: structure
```
Simplify the attention list and show missing limits on Insurance

Context: Seven agent questions are split across two lists and the email covers four; missing limits look fine in the table; the attention list has the weakest header on the page.

CHANGES
1. In the Needs attention list, merge "Good to know" items that have a question into the one "Ask your agent N questions" row. The single email button drafts all of them. Informational items without a question stay in a collapsed "Good to know" note.
2. Inside the opened questions list, remove the per-question "Ask your agent" button. Keep "Why Walkup says this", "Our agent answered" and "Not relevant to us".
3. In the coverage table, when a line is on file but its limit is not recorded, show "Limit not recorded" (muted) under the coverage name and count it as one question for that line. Never show a guessed value.
4. Give Needs attention the navy page-card header (Card navy) with the title "Needs attention" and the count, matching the other cards.

GUARDRAILS
- Keep every capability, including dismiss, restore, answered, and track bills.
- Don't change the coverage check rules or other pages.
- Use existing CSS variables and tokens.
- Never fabricate data.
- No commits or production migrations until told.

WHEN DONE, CHECK
- Screenshot Your coverage with the questions list closed and open
- Nothing scrolls sideways at 380px
- The email lists every question in the row
- List every file changed
```
