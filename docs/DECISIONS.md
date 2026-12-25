# Decision log

Running record of decisions that are settled. Where this conflicts with
`HOA_Manager_Spec.md`, **this file wins** — the spec is preserved as written and
is not edited in place.

Each entry records who decided and when, because "the spec says so" is not
useful six months from now when the reasoning matters.

---

## 1. Tax accounting method: **cash**

**Decided:** Doug, 2026-07-28. **Status:** settled, pending CPA review.

The 1120-H is filed on the cash method. The books remain modified cash —
assessments accrue as receivables, expenses record when paid.

**These are not the same basis, and the difference is material.**

Book income includes assessments charged but not collected. Tax income does
not. Delinquency falls almost entirely on exempt function income, so an unpaid
owner *lowers* the exempt ratio on the tax basis while the books look healthy.
In a four-unit building one delinquent owner is 25% of assessment income, which
is enough to move the 60% test.

Consequences:

- The tax module reads cash movements, never the income statement (see #3).
- A **book-to-tax reconciliation report** is required. It is not in the
  original spec.
- **Prepayments are taxable income in the year received.** An owner paying next
  year up front creates a book liability (account 2100) and current-year tax
  income. This is a reconciling item.
- Timing affects the *ratio*, not the tax due — assessments are exempt function
  income and excluded from taxable income either way. But failing the 60% test
  forfeits the §528 election entirely, so the ratio is what matters.

**Top item for CPA review.** The entire tax module rests on this.

---

## 2. Capital expenditures: expensed if minor, capitalized otherwise

**Decided:** Doug, 2026-07-28. **Status:** settled; threshold is a default.

Threshold defaults to **$2,500**, stored per association and editable
(`associations.capitalization_threshold`). That figure is the IRS de minimis
safe harbor for taxpayers without an applicable financial statement,
Treas. Reg. §1.263(a)-1(f) — a defensible number rather than an invented one.

The 90% test counts expenditures for acquisition, construction, management,
maintenance and care of association property. **Capital expenditures count in
the numerator whether or not they were booked as an expense.** So the
capitalize/expense choice changes the balance sheet and the income statement
but must not change the 90% test.

The original seed chart of accounts put `5080 Capital Improvements` in as an
expense, which made the 90% test convenient and the income statement wrong — a
roof replacement would have shown as a catastrophic operating loss. Superseded
by this decision plus #3.

Depreciation is **not** being built. Under 1120-H it is only relevant if
allocable to non-exempt income production, which for a building this size is
almost certainly immaterial. On the CPA list, not decided here.

---

## 3. Both 1120-H tests read cash movements, not account balances

**Decided:** Claude, 2026-07-28, as a consequence of #1 and #2. **Status:** settled.

- **60% income test** — debits to cash accounts, classified by the credit leg
- **90% expenditure test** — credits to cash accounts, classified by the debit leg

Every cash receipt and disbursement, classified by whatever the other leg of
the entry hits. This handles assessments, reserve interest, laundry income,
ordinary repairs and capitalized roofs uniformly; it is correct whether an
outlay was expensed or capitalized; and it is correct on the cash basis by
construction.

Schema cost: one flag, `accounts.is_cash_account`. No new tables.

---

## 4. Vendor TINs: last four digits only

**Decided:** Claude, 2026-07-28. **Status:** settled unless challenged.

The original schema said "store full TIN encrypted, out of band" — right
instinct, no mechanism. For a sole proprietor the TIN *is* a Social Security
number.

Store `tin_last4` plus the W-9 PDF in Storage. 1099-NEC is filed once a year by
a human who can read the number off the W-9. Storing full TINs buys nothing
operationally and creates a serious breach liability for a product whose
customers are four people in a condo building.

---

## 5. All ledger writes go through a SECURITY DEFINER RPC

**Decided:** Claude, 2026-07-28. **Status:** settled — architectural.

Journal entry balance is enforced by a `DEFERRED` constraint trigger, which
fires at commit. **PostgREST runs every request in its own transaction**, so
inserting an entry and then its lines as two client calls fails every time: the
entry commits alone and unbalanced.

Therefore `post_journal_entry(header, lines[])` is the only write path into the
ledger. Nothing inserts into `journal_entries` or `journal_lines` directly.

This makes "no unbalanced entries" and "no business logic in the client" the
same decision, and it means the RPC is the foundation everything else sits on.
It is built before any screen exists.

---

## 6. Identity: `persons` + `role_grants`, not `owners` + `memberships`

**Decided:** Claude, 2026-07-28. **Status:** settled.

In a self-managed 2–6 unit building **every board member is also an owner** —
that is the premise of the product. The original schema's
`unique (association_id, auth_user_id)` on `memberships`, with a single `role`
column, made that unrepresentable.

It also kept `owners.auth_user_id` and `memberships.auth_user_id` as two
independent sources of truth for "which login is this person," with nothing
keeping them in sync.

One `persons` row per human per association. Roles are grants; a person may
hold several. RLS helpers therefore ask "does this person hold *any* role
permitting this," which is the correct shape regardless.

---

## 7. Ownership percentages are amendments, not effective-dated rows

**Decided:** Claude, 2026-07-28. **Status:** settled.

Storing one row per (unit, percentage, date range) makes "percentages sum to
exactly 100% per association per date" a constraint over every date in the
union of all interval boundaries — hard to write, worse to debug.

One amendment carries one effective date and a complete set of lines covering
every unit. The constraint becomes "lines sum to 100 within the amendment."
Slice 5's §22.1 resale packet gets the amendment history for free.

---

## 8. `ON DELETE RESTRICT`, and associations are soft-deleted

**Decided:** Claude, 2026-07-28. **Status:** settled.

The original schema cascaded from `associations` to everything. One DELETE
would have destroyed an entire ledger, contradicting the immutability and audit
invariants. Financial FKs are RESTRICT; associations carry `deleted_at`.

An accounting system should make destroying history difficult by construction.

---

## 9. Posted entries are immutable immediately, not at period close

**Decided:** Claude, 2026-07-28. **Status:** settled — stricter than the spec.

The spec required closed *periods* to be immutable. That leaves a months-long
window in which a posted entry can be edited and the audit log is the only
record it happened.

An entry is a draft until posted. Once posted it cannot be updated or deleted;
corrections are reversing entries. Closed-period enforcement remains, as a
second layer.

---

## 10. Pricing: flat annual, provisional

**Decided:** Doug (deferred), Claude default, 2026-07-28. **Status:** superseded by #42 (2026-10-16).

No seat counting, no feature gating built. The only pricing model that would
change Slice 1 is a tax-season paywall, which needs gating woven in from day
one. Revisit before launch, not before Slice 2.

---

## 11. Multi-association in the data model, single-association UI

**Decided:** Claude, 2026-07-28. **Status:** settled for Slice 1.

The schema already supports one person across several associations. No
association-switcher UI in Slice 1. Adding one later is a UI change, not a
migration.

---

## 12. 2158 N. Damen is a test fixture

**Decided:** Doug, 2026-07-28. **Status:** settled.

No real financial data goes in during Slice 1. This unblocks sequencing but
does **not** move the RLS, audit or immutability work — those are cheap now and
the whole build order rests on them.

The fixture should be deliberately awkward, because that is what exercises the
tests:

- one delinquent owner
- reserve interest (non-exempt income inside a restricted fund)
- one capital item above the threshold
- a mid-year ownership change

---

## 13. Operating fund bears the tax on reserve interest

**Decided:** Doug, 2026-07-28. **Status:** settled.

Reserve interest is non-exempt income earned inside a restricted fund, but the
income tax on it is paid from operating.

That requires an **explicit inter-fund journal entry** — never an implicit
one — and it is the single most common real transaction that touches both funds
and the tax computation. It gets a test case.

Note `5900 Income Tax Expense` is a **non-exempt** expenditure. Paying the tax
therefore hurts the 90% ratio slightly. That is correct and unavoidable, but it
means an association with substantial reserve interest sees its 90% headroom
shrink as a direct consequence of earning that interest.

---

## 14. Bad debt is contra-income, not bad-debt expense

**Decided:** Doug, 2026-07-28. **Status:** settled.

Writing off an uncollectible assessment reverses the book receivable and the
book income. It does not create an expense.

**Under the cash method this has no tax effect at all.** The uncollected
assessment was never tax income (DECISIONS #1), so writing it off changes
nothing on the return — no income to reverse, no expenditure to add. It is
purely a book entry.

That is also why contra-income is the right choice: booking a bad-debt
*expense* would have added a non-exempt expenditure to the 90% denominator and
depressed the ratio for what is, on the tax basis, a non-event.

---

## 15. Local-first development. No cloud project, no domain.

**Decided:** Doug, 2026-07-28. **Status:** settled for now.

No Supabase cloud project, no Vercel project, no domain. Development runs
against **PGlite** — real Postgres compiled to WASM, in-process, driven from
Vitest (`tests/db/harness.ts`).

This machine has no Docker and no Homebrew, so `supabase start` is unavailable
without an admin install. PGlite needs neither.

**What this proves:** DDL, constraints, triggers, exclusion constraints, and
RLS policies. It is real Postgres with the real planner and the real RLS
engine, so a policy that passes here behaves the same in production.

**What it does not prove:**

- PostgREST behaviour, including the one-transaction-per-request property that
  forces DECISIONS #5. That has to be confirmed against a real project.
- Supabase Auth. `auth.users` and `auth.uid()` are stubs in the harness — good
  enough for policies to compile and run, nothing more.
- Storage, edge functions, connection pooling, extension availability parity.

Before any real data exists, the schema must also be applied to an actual
Supabase project and the RLS suite re-run there.

---

## Still open

| # | Question | Blocks |
|---|---|---|
| A | CPA review of the cash-method treatment and the 60%/90% computations | Filing anything, not building |
| D | Domain name | Deploy only; deferred by #15 |
| E | Additional launch states beyond Illinois | Slice 4 only |

---

## 16. The app runs against PGlite over a Postgres socket

**Decided:** Claude, 2026-07-29, extending #15. **Status:** settled for local work.

`npm run dev:db` serves PGlite on the Postgres wire protocol at
`127.0.0.1:5433`; the Next server connects with node-postgres. Every query runs
as `authenticated` with `request.jwt.claim.sub` set, so the 0002 policies apply
to the UI exactly as they will in production. There is no privileged path in
the app — a page that forgets to scope a query is still stopped by the
database.

Two constraints worth knowing:

- **The pool must be size 1.** PGlite serves one connection at a time; a larger
  pool resets the socket mid-query. `DATABASE_POOL_MAX` raises it for Supabase.
- **Identity is a cookie** (`src/lib/session.ts`). Not an auth system. It exists
  so the policies can be exercised through the UI and must not survive contact
  with a real deployment.

---

## 17. `units` is readable by all members and is NOT an access check

**Decided:** Claude, 2026-07-29, after a leak found by testing the UI. **Status:** settled.

The owner statement page originally gated on `select from units`. Because
`units` is a configuration table readable by every member — deliberately; an
owner knows their building has three units — navigating directly to a
neighbour's unit URL rendered a real statement shell, titled with that unit,
showing a confident `$0.00` balance.

The financial rows were correctly empty. The page still should not have
rendered.

**How to apply:** gate on `unit_owners`, which carries the correct policy —
board and accountant see every row, an owner sees only their own. An empty
result is then indistinguishable from "does not exist", which is the point:
leaking "this unit exists but is not yours" is still a leak.

The same class of bug produced a fabricated `$0.00` on the overview page.
Anywhere a `LEFT JOIN` crosses an RLS boundary, absence must render as
"not visible to you" and never as zero. **A false zero is worse than a blank.**

---

## 18. supabase-js replaces node-postgres; #15 and #16 are superseded

**Decided:** Doug, 2026-07-29. **Status:** settled.

The app talks to Supabase over PostgREST with the publishable key, using
`@supabase/ssr`. Real Supabase Auth; the dev-cookie identity from #16 is gone,
along with `src/lib/db.ts`, `src/lib/session.ts`, the `pg` dependency and the
PGlite socket server.

**There is no service-role client anywhere in this codebase, deliberately.** The
service role bypasses RLS entirely, and the policies in 0002 exist precisely so
authorization does not depend on application code remembering to scope a query.
Anything that genuinely needs to bypass RLS should be a `SECURITY DEFINER`
function with its own authorization check — the pattern `post_journal_entry`
already uses — not a privileged client.

Two consequences worth knowing:

- **PostgREST cannot express GROUP BY**, so every aggregate moved into views
  (0008). That is a better home for them anyway: versioned, reviewable, and
  identical for every caller.
- **A `SUM` over zero RLS-visible rows returns 0.** Every aggregate view that
  can be filtered therefore also exposes a `COUNT`, so the UI can distinguish
  "nothing owed" from "not yours to see" (DECISIONS #17).

Offline development against PGlite is no longer possible for the *app*. The
test suite still runs entirely offline against PGlite, so migrations, triggers
and policies remain testable with no network. That was the part worth keeping.

Verified over real HTTP with the anon key: every table returns `[]`,
`post_journal_entry` returns `42501 permission denied`, and `tg_audit` returns
404 — it is no longer part of the API surface at all.

**Still unverified:** the claim in #5 that PostgREST runs each request in its
own transaction, which is the entire justification for the RPC. Proving it needs
an authenticated post over HTTP.

---

## 19. Development sign-in: a real account, not an auth bypass

**Decided:** Doug, 2026-07-30. **Status:** temporary — remove before real data.

`/login` shows a one-click "Sign in as dev user" button in development. It
performs a real Supabase password sign-in as `walkup-dev@dscollective.io` and
receives an ordinary JWT, so `auth.uid()` is populated and every policy in 0002
applies exactly as it does to any other user.

**It is deliberately not a bypass.** Faking a session, or reading with the
service role, would make every page appear to work while testing nothing — RLS
is the only thing standing between one owner and a neighbour's balance, so a
development shortcut that skips it would hide the single class of bug that
matters most here.

Gated on two independent conditions, both required: `NODE_ENV !== "production"`
and both `DEV_AUTH_*` variables present. Neither holds on Vercel. The variables
are deliberately absent from `.env.local.example` so they cannot be copied into
a deployment by habit.

The account is separate from Doug's own login and holds `board_admin` plus
`owner` on Unit 3. **Delete it, and its person and role_grant rows, before any
real financial data exists.**

**Update 2026-11-11: sign in as any role.** `/login` now lists a "Sign in as" button for each of the seven
roles. Each is a real account holding only that role (the board admin is the original dev account; the other six
are `walkup-dev+<role>@dscollective.io`, seeded into the dev database by `scripts/dev/role-accounts-sql.mjs`),
so RLS, the sidebar and the data are exactly what that person sees. The button also answers the two-step check
(the original account from `DEV_AUTH_TOTP_SECRET`; the others enrol an authenticator on first use and keep its
secret in the gitignored `.env.dev-role-totp.local`). Same two gates as before, so it never exists on Vercel.
`node scripts/dev/role-accounts-sql.mjs --remove` prints the SQL that deletes the six accounts. They carry
fake names and the owner shares Unit 4; delete them before real data is loaded into the dev project.

---

## 20. Money must cross the API boundary as text

**Decided:** Claude, 2026-07-30, after the tax page crashed. **Status:** settled — invariant.

**PostgREST serializes `NUMERIC` to a JSON number**, which is an IEEE 754
double. `node-postgres` returns `NUMERIC` as a string. So moving to supabase-js
silently routed every money value through a float — the exact failure mode
`NUMERIC(14,2)` exists to prevent.

It surfaced as a crash rather than a rounding error only because `toCents()`
refuses anything that is not a plain decimal string. Had that function been
more permissive, this would have been a quiet loss of precision inside a tax
computation, which is the worst place for one.

**How to apply:** any money column feeding arithmetic is cast `::text` in SQL
before it crosses the API boundary — see `form_1120h_figures` in 0011.
`toCents()` throws a specific error naming this cause if it ever receives a
number again, and a regression test asserts that.

Display-only money is still read as a JSON number and formatted with
`Intl.NumberFormat`, which is acceptable: nothing is computed from it. Anything
that feeds a total, a ratio or a tax figure is not.

---

## 21. PGlite does not model deferred-trigger privileges. Verify writes against Supabase.

**Decided:** Claude, 2026-07-30, after shipping a broken ledger. **Status:** settled — process rule.

Migration 0007 revoked `EXECUTE` on `check_entry_balanced` from `authenticated`,
on the reasoning that Postgres does not check `EXECUTE` when a trigger fires.
That is true of the *trigger function*. It is not true of a function the
trigger body then calls: that is an ordinary, privilege-checked call, made as
the current user, which at commit time is `authenticated`.

**Every ledger write by a signed-in user failed with `42501`. It reached the
live project.** The local suite stayed green — PGlite ran the identical post,
with the identical privileges, successfully.

**How to apply:**

- The test harness is trustworthy for DDL, constraints, RLS policies and
  trigger *logic*. It is **not** trustworthy for privilege resolution inside
  deferred triggers.
- Any migration that changes `GRANT`/`REVOKE` must be exercised against
  Supabase over HTTP with a real JWT before it is considered done. Green tests
  are not sufficient evidence for that class of change.
- Prefer a static assertion where possible: `migrations.test.ts` now asserts
  `has_function_privilege('authenticated', ...)` for every function the
  deferred triggers call. A static check survives the harness's runtime
  differences.

Fixed in 0012. DECISIONS #5 is now verified end to end over PostgREST: a
balanced post returns a uuid, an unbalanced post is rejected at commit with
`debits 10.00, credits 9.00, difference 1.00`, and nothing is left behind.

---

## 22. Operations layer: three deliberate limits

**Decided:** Doug asked for these; Claude narrowed three. 2026-07-30. **Status:** settled.

Maintenance tickets, contractor profiles, recurring bills, insurance tracking
and document storage are built (0013). Three of the requests were narrowed
rather than delivered as asked, and the schema comments say so at the point of
use:

**No payment initiation.** `recurring_bills` records what is due and whether
autopay is already arranged *at the utility or the bank*. Walkup does not store
banking credentials and never moves money. For a four-unit association that is
the safer arrangement — no software holding the association's credentials, and
no single point of failure if a volunteer's account is compromised. Real ACH
would need a provider, NACHA obligations, and a much larger trust surface than
this product has earned.

**No automatic sending.** `contractor_messages` holds drafts; a person approves
and sends each one, from their own mailbox via `mailto:`. The database refuses
a row marked `sent` without an approver. An association that accidentally
emails a contractor something reading like an authorisation to begin work has a
real problem, and the volunteer doing this at 10pm is exactly who would not
notice. Sending from the board's own mailbox also means the contractor's reply
reaches a human.

**Addendum, 2026-10-14: #36 narrows "No automatic sending".** Walkup now sends
its own email (dues reminders, statements, late-fee notices, announcements),
but only after a board administrator has approved it, as a reviewed batch or a
standing rule they switched on, within limits enforced in the database. The
reasoning above still holds for everything else: messages to contractors,
insurance agents and brokers remain drafts the board sends from its own
mailbox, and no model writes an email. "No payment initiation" is untouched.

**No brokering.** `insurance_quotes` records what carriers offered so renewals
can be compared year on year, and flags when no alternative quotes were
obtained. Advising on or placing insurance is a licensed activity. The page
says so.

---

## 23. Anything computing an aggregate must be SECURITY DEFINER

**Decided:** Claude, 2026-07-30, after the third instance. **Status:** settled — invariant.

`tg_ticket_reference` computed `max(reference) + 1` as SECURITY INVOKER, so the
SELECT inside it ran under RLS. An owner sees shared-area tickets and their
own, not a neighbour's — so with tickets 1 (shared), 2 (Ada's) and 3 (Bo's),
Ada's view stopped at 2 and reporting a problem assigned her number 3, which
collided.

The failure mode is what makes it worth an entry: the more private data a
building accumulates, the more often an owner simply cannot report a problem,
failing on a unique constraint that says nothing about why.

This is the third instance of one shape — logic assuming it can see every row,
running under RLS that cannot (see #17 and #21).

**How to apply:** any function computing a maximum, count, sum or sequence
across a table must be `SECURITY DEFINER` with a pinned `search_path`, or it
silently means something different for each caller. Trigger functions that only
touch `NEW`/`OLD` are unaffected.

---

## 24. Bank feed (Plaid): read-only, extending #22

**Decided:** Doug, 2026-08-01. **Status:** settled.

Doug asked to link a BMO account so transactions show up in Walkup and bills
can autopay. The second half is declined — #22 already ruled out payment
initiation, and nothing about this request changes that reasoning. Autopay
means holding a live credential that can move the association's money, which
is exactly the single point of failure #22 was written to avoid for a
building this size.

The first half is a different risk profile and is built (0016): a Plaid
connection that can only read transactions, shown alongside the books on
their own page, never posted into the ledger. A board member still records
payments and bills the existing way. If auto-matching or draft-entry import
is wanted later, that is a new decision, not an extension of this one — it
changes what can silently enter a tax-relevant ledger, which #1 and #20 both
care about.

**How to apply:**

- The Plaid access token is a live credential, worse than a password since it
  doesn't expire on its own. It lives in `bank_connection_secrets`, RLS
  enabled with zero policies — not even board_admin can `SELECT` it through
  PostgREST. The only access path is `store_bank_connection()` and
  `get_bank_access_token()`, both `SECURITY DEFINER`, same shape as
  `post_journal_entry()` (#5).
- That table is deliberately **not** on `tg_audit()`'s list. The trigger
  serializes the whole row to JSONB into `audit_log`, which board_admin can
  read — auditing the secrets table would leak the token into a place it was
  just fenced out of.
- Plaid reports transaction amounts positive-out. Everything else in this app
  reads positive-in (Moss/good), so the sign is flipped once at the sync
  boundary (`bank_transactions.amount`) rather than leaving every future
  reader to remember Plaid's convention.
- Connecting, syncing and disconnecting are board_admin only — not
  board_member. Viewing the resulting feed follows the same audience as the
  ledger (`can_read_financials`).

---

## 25. Document text is redacted before the model, not after
*Decided: Claude, 2026-08-04, while building the document hub. Status: settled — invariant.*

The hub reads text out of uploaded files so they can be searched and filed
automatically. A W-9 is one of the documents a board is told to keep, and for
a sole proprietor the TIN on it **is** a Social Security number.

#4 keeps full TINs out of this database on purpose: `tin_last4` plus the W-9
itself in Storage, and nothing else. Reading text out of that W-9 would have
quietly undone it — the number would have landed in `documents.extracted_text`,
been copied into `audit_log` by the row trigger, sent to a third party in every
classification prompt, and become readable by board_admin forever. None of that
is a decision anyone would have made on purpose; it would have arrived as a
side effect of a search feature.

So redaction happens at the extraction boundary, before the text is used for
anything: before the prompt, before the database, before the search index. The
classifier does not need somebody's SSN to recognise a W-9.

**How to apply:**

- `redactTaxIds()` runs inside `extractDocumentText()`, not in its callers.
  There is no code path that returns un-redacted text, so no future caller can
  forget.
- It is deliberately over-inclusive: a bare nine-digit run is redacted even
  though it is sometimes a reference number. A slightly worse search index and
  one leaked SSN are not the same size of mistake.
- `documents` is audited by `tg_audit_document()` (0019), which strips
  `extracted_text` and `extraction` before writing to `audit_log` — belt as
  well as braces, and it also stops the log becoming a second copy of every
  document.
- The same reasoning applies to anything added later that reads file contents:
  export bundles, share links, email intake. Redaction belongs at the point the
  bytes become text, once.

---

## 26. MFA is required for every Walkup user, enforced at the database

*Decided: Doug, 2026-08-05, answering Plaid's production security
questionnaire. Status: settled.*

Plaid's review asks whether MFA is in place before a consumer can reach Plaid
Link. Walkup had none — password-only login via Supabase Auth, no second
factor anywhere. Rather than answer "no" or, worse, "yes" without it existing,
this makes it real: TOTP-based MFA (authenticator app), required for every
signed-in user, not only board_admin. Scope was Doug's call — the narrower
option (board_admin/accountant only, since only they reach Plaid Link) was
available and rejected in favor of a single enforcement point with no
role-based branching to get wrong.

A UI redirect alone would not have been a security control, only a
suggestion — anyone with a password-only (AAL1) session could still call
PostgREST directly and skip it. So enforcement is in two places doing two
different jobs:

- `src/proxy.ts` / `src/lib/supabase/proxy.ts` — routes a signed-in user to
  `/account/mfa` (no verified factor yet) or `/login/mfa-challenge` (factor
  exists, this session hasn't cleared it) before they reach anything else.
  This is the UX: it is what makes "before Plaid Link is surfaced" true.
- Migration `0025_mfa_enforcement.sql` — the real authorization. One new
  helper, `session_is_aal2()`, reading the `aal` claim off `auth.jwt()`
  exactly the way `auth.uid()` already was. It is wired into the three
  functions nearly every policy already calls — `has_role_in`,
  `owned_unit_ids`, `current_person_id` — rather than edited into every
  policy individually, so it automatically covers `post_journal_entry()` and
  `store_bank_connection()`/`get_bank_access_token()` (0016) along with every
  `can_read_financials`/`is_board`/`is_member` read policy.

**How to apply:**

- New users (and Doug's own account, and the `walkup-dev@dscollective.io`
  dev account) are forced through `/account/mfa` on first sign-in after this
  ships — there is no grace period, per the "everyone" scope decision above.
- **Known, accepted gap:** `persons_select` and `persons_update` (0002) also
  allow `auth_user_id = auth.uid()` directly, for a person reading/editing
  their own contact details. That path does not run through
  `has_role_in`/`owned_unit_ids`/`current_person_id`, so it is reachable at
  AAL1. It exposes only a person's own name/contact info, never financial
  data — judged not worth the added complexity of gating right now, but
  tracked here and in `docs/SECURITY_POLICY.md` rather than left silent.
- `tests/db/harness.ts`'s `asUser()` defaults every test to `aal: "aal2"` so
  existing tests keep asserting role-based access, not MFA state.
  `tests/db/mfa-enforcement.test.ts` tests the gate itself at `aal1`.
- If a future integration needs its own narrower MFA requirement (e.g.
  step-up auth just before a destructive action), that is a new decision —
  this one intentionally does not distinguish "MFA for Plaid" from "MFA for
  everything," on purpose, to keep one enforcement point.

---

## 27. Plaid production readiness: fail-closed environment, real disconnect

*Decided: Doug, 2026-09-08, moving the bank feed from Plaid Sandbox to Plaid
Production ahead of the first live deployment. Status: settled for the code
changes below; the deployment itself (Vercel project, production Supabase
project, Plaid dashboard registration) is tracked outside this file as
operational setup, not a design decision.*

Three problems specific to going live, none of which sandbox ever exercises:

**`PLAID_ENV` had a silent default.** `plaidClient()` fell back to `"sandbox"`
when the variable was unset. A missing env var in a deploy would not fail —
it would quietly connect to sandbox in what everyone believed was production,
which is a worse failure than a crash: Link opens, a token comes back, and
nothing ever touches a real bank. Fixed to throw unconditionally when unset,
in every environment including local dev. Deliberately **not** conditioned on
`NODE_ENV`: `NODE_ENV` is `"production"` for `next build` run locally and for
every Vercel Preview deployment, not only the one that matters, so branching
on it would reintroduce the same class of bug one level up. One rule, no
exceptions, is the only version of this that can't be gotten wrong.

**Disconnecting a bank never told Plaid.** `disconnectBank()` called only
`revoke_bank_connection()`, which deletes the locally-stored access token.
Invisible in sandbox. Against a real account, this would mean the token
needed to remove the Item at Plaid is destroyed *before* Plaid ever hears
about it — `itemRemove()` requires an access token, and this would have just
deleted the only copy. The Item stays live and billable at Plaid forever with
no way left to retire it through the API.

Fixed order: fetch the token, call `itemRemove()`, **then** revoke locally —
revoking always runs regardless of whether Plaid could be reached. This is
deliberately fail-open on the Plaid-side call: a live access token still
sitting in Walkup's own database after a board admin explicitly asked to
disconnect is worse than an Item that's merely still live at Plaid, because
`bank_connections.plaid_item_id` survives forever (rows are never
hard-deleted, per the note in `0016_bank_feed.sql`) and can be removed by
hand in the Plaid dashboard if the API call ever fails. Migration `0026` adds
`plaid_item_removed_at` as the durable, queryable record of which disconnects
still need that manual cleanup — `plaid_item_removed_at is null and status =
'disconnected'` is the whole query.

**OAuth institutions can't complete without changes.** Most large US banks
require an OAuth redirect in production; Plaid Link sends the browser away
and expects to be reopened with the *same* link token plus
`receivedRedirectUri` on return. The connect button minted a fresh token on
every mount, which is the wrong token for that reopen. Fixed with a
dedicated `/bank-feed/oauth` landing route and the link token stashed in
`localStorage` before `open()` — not derived from a fresh `createLinkToken()`
call, and not read from a `?oauth_state_id` query param on `/bank-feed`
itself, so the registered redirect URI can stay query-free the way Plaid
requires.

**`redirect_uri` comes from one explicit env var, never `VERCEL_URL` or a
request header.** Plaid requires exact pre-registration of every redirect
URI. A per-deployment preview URL changes on every push and can never be
registered, so deriving it dynamically would always be wrong for Preview
deployments — better to omit the field there (non-OAuth institutions and
local dev keep working; OAuth institutions fail loudly and specifically at
the bank) than to send a URI that will never match.

**How to apply:**

- `src/lib/plaid.ts` throws naming exactly which variable is missing
  (`PLAID_ENV`, `PLAID_CLIENT_ID`, or `PLAID_SECRET`) rather than sending
  `undefined` into a header and surfacing a confusing error from inside the
  Plaid SDK.
- `disconnectBank()`'s three Plaid outcomes: token already gone (idempotent
  re-click, no Plaid call needed), `itemRemove()` succeeds or the item was
  already removed at Plaid's end (`ITEM_NOT_FOUND` / `INVALID_ACCESS_TOKEN`),
  or an unknown failure — only the last one returns a `warning` alongside
  `ok: true`, never blocking the local disconnect.
- Known, accepted gaps carried forward, not fixed here: no webhook and no
  `ITEM_LOGIN_REQUIRED` re-auth path (a stale connection surfaces only as a
  sync error, not a proactive notice), and `syncBankTransactions()`'s
  unbounded `while (hasMore)` loop could exceed a serverless function's
  timeout against a real account's transaction history.
- `client_user_id` on `linkTokenCreate` is still the association, not a
  person — every board member of a building shares one Plaid-side identity.
  Not addressed here; flagged so it isn't mistaken for an oversight later.


**Addendum, 2026-10-14 (the "Known, accepted gaps" above, as they stand
now).** Update mode exists: a stale connection no longer surfaces only as a
sync error. `isLoginRequired()` marks it `error`, the Bank feed shows
Reconnect (`ReconnectButton`), and `createUpdateLinkToken()` opens Link in
update mode against the same Item, so nothing is re-imported. Plaid's item
webhooks now reach the app too (#37: a signed `ITEM_LOGIN_REQUIRED`,
`PENDING_DISCONNECT`, `USER_PERMISSION_REVOKED` or `USER_ACCOUNT_REVOKED`
flips the connection to `error` without waiting for the next sync). The sync
loop is bounded: at most 20 pages a run, the cursor saved after each page, a
restart from the starting cursor if Plaid reports a mutation during
pagination, and a dead token (`ITEM_NOT_FOUND`, `INVALID_ACCESS_TOKEN`,
`USER_PERMISSION_REVOKED`, `INVALID_PRODUCT`) is marked `error` so the cron
stops retrying it. `client_user_id` is now `sha256("walkup:plaid-client-user:"
+ auth uid)`, one per signed-in person, not the association. Still open: a
dead-token connection shows the same Reconnect button (a persisted reason
column is needed to tell them apart), a failed `/item/remove` is not shown on
the Bank feed page, and closing an association does not yet disconnect its
banks. The text above is left as written; this records what changed.

---

## 28. One narrow, explicit exception to "no service-role client anywhere" — the daily bank sync cron

*Decided: Doug, 2026-09-09, adding an unattended daily sync (`src/app/api/cron/sync-bank-feeds/route.ts`)
on top of the manual "Sync now" button. Doug chose this over the alternative
(a Postgres-side job via `pg_cron`/`pg_net`, keeping the service-role key out
of the app entirely) explicitly, after being shown the tradeoff.*

Invariant #18 says no service-role client anywhere in the app, and until now
that has held with zero exceptions — every write goes through RLS or a
SECURITY DEFINER RPC that checks `auth.uid()`. A daily unattended sync breaks
that premise at the root: there is no signed-in board member at noon for
`auth.uid()` to resolve to, so every existing Plaid code path (which reads
the access token via `get_bank_access_token()`, itself gated on
`is_board(auth.uid())`) would simply refuse to run.

The fix is not to weaken that gate — it's to accept that exactly one code
path needs to bypass it, and keep that bypass as small and visible as
possible:

- `SUPABASE_SERVICE_ROLE_KEY` lives in Vercel's env vars again, scoped to
  Production only, and is read by exactly one file:
  `src/app/api/cron/sync-bank-feeds/route.ts`. It is not exported, not
  re-used by any helper another route could import, and the route's own
  header comment says explicitly that nothing else should touch it.
- That route trusts nothing but a shared secret: Vercel Cron sends
  `Authorization: Bearer $CRON_SECRET` automatically when `CRON_SECRET` is
  set (`vercel.json`'s `crons` entry, `0 18 * * *` — see below for what that
  schedule actually means), and the route 401s on anything else, 500s if
  `CRON_SECRET` isn't configured at all rather than silently accepting
  every request.
- The actual Plaid-calling logic (the `transactionsSync` cursor loop, the
  `bank_transactions` upsert) was extracted into `src/lib/plaid/sync.ts`'s
  `syncOneConnection()` so the cron route and `syncBankTransactions()` (the
  manual button, still running as the real signed-in user) share one tested
  implementation — the cron route differs only in *how* it resolves the
  access token (a direct `bank_connection_secrets` read, since
  `bank_connection_secrets` has zero RLS policies by design and the RPC's
  `is_board()` check would fail under a service-role session anyway) and
  *who* it iterates over (every association's active connections, not one).

**Known caveat, not fixed here:** `vercel.json`'s cron schedule
(`0 18 * * *`) is a fixed UTC time — Vercel Cron does not shift for daylight
saving. 18:00 UTC is genuinely noon Central only during Standard Time
(roughly early Nov–early Mar); for the other ~8 months of the year, while
Central is on Daylight Time, this actually fires at 1pm local, not noon.
Fixing that for real means either updating the cron expression twice a year
or computing the offset at request time and using it to decide whether to
run — neither is implemented; the schedule was set to match "noon CST"
literally, as asked, with this drift called out rather than silently
accepted.

*(2026-10-14: two further narrow entry points, the reminder cron and the
Resend webhook, are covered by #36. #37 adds the Plaid webhook as another.)*

## 29. The bank feed is how entries reach the ledger (supersedes the "never posted" half of #24)

*Decided: Doug, 2026-09-17. Asked directly whether the new Financial
Statements should read the hand-kept ledger or the bank feed, and shown the
difference — the ledger is what a board member types in; the feed is what the
bank says happened — Doug chose: "the transactions from the bank should feed
the ledger. That should be the source of truth. Once the bank is linked, the
transactions should be saved even if the bank is disconnected … and if it is
reconnected, then the transactions should not be double counted."*

#24 built the feed as a read-only cache "shown alongside the books, never
posted into the ledger", and said that if draft-entry import were wanted
later "that is a new decision, not an extension of this one." This is that
decision. What it does NOT change: #1 (the 1120-H is computed from cash
movements), #5 (only SECURITY DEFINER functions write the ledger), #18/#28
(no service-role writes except the one cron read path), the token handling
in #24's own "how to apply" bullets, and the immutability of posted entries.

How a bank transaction becomes a ledger entry (0035 schema, 0036 functions):

- **A row is categorized, then posted, as two separate steps.** The board
  sets `posting_kind` (`expense` / `income` / `dues` / `transfer` /
  `excluded`) plus its target on the `bank_transactions` row itself — a real,
  queryable "ready but not yet in the books" state. `post_bank_transaction()`
  then writes the entry and sets `journal_entry_id` exactly once. A row with
  a `journal_entry_id` cannot be posted again; that column is the whole
  double-posting guard.
- **Posting goes through the existing RPCs wherever a subsidiary table
  exists.** Expenses through `record_expense()` (so `expenses` — which
  `/budget`'s monthly actuals, the dashboard, and the 1099 view read — stays
  correct); dues through `record_payment()` when the unit has an open
  charge (FIFO by due date, so unit balances and delinquency clear). A
  journal-only expense would balance perfectly and still be invisible to the
  budget page. Only non-dues income and cash-to-cash transfers go straight
  to `post_journal_entry()`, because they have no subsidiary table.
- **Dues are cash-basis unless there is something to apply them to.** No
  open charge ⇒ debit cash / credit 4000 Regular Assessments on the day the
  deposit landed, `unit_id` on both lines. This matches #1: the 1120-H reads
  cash movements, and a deposit into a cash account classified by an
  exempt-income credit leg is exactly what the 60% test counts.
- **Transfers stay off the P&L.** A move between the association's own
  accounts posts cash-to-cash with `source = 'transfer'`. That needs the
  other account to exist in the chart as cash; `create_cash_account()`
  (asset, `is_cash_account = true`, 10xx code) exists for "Chase Checking"
  and the like. Every connection carries `cash_account_id` + `fund_id` —
  which ledger account the bank account *is* — defaulting to 1000 Operating
  Cash / Operating fund at connect time.
- **Undo is a reversal, never a deletion.** `unpost_bank_transaction()` posts
  a mirror entry (`source = 'reversal'`, `reverses_entry_id`, same date and
  fiscal year so the pair nets to zero in the period of the mistake), deletes
  the subsidiary `expenses`/`payments` row so budget and balances reflect the
  correction, and clears `journal_entry_id` so the row can be re-categorized.
  The journal keeps both halves forever.
- **Pending never posts.** Plaid replaces a pending transaction with a
  settled one under a new ID; posting the pending one would double-post.
- **Plaid retractions never delete a posted row.** `sync.ts` sets
  `removed_at` instead; a retracted-but-posted row is flagged for the board
  to undo by hand if the bank was right. (Un-posted pending rows being
  replaced by their settled twin are also just marked — nothing is hard
  deleted from `bank_transactions` any more.)
- **Reconnecting adopts, it does not duplicate.** Plaid transaction IDs are
  scoped to an Item; a disconnect/reconnect gives every transaction a new
  ID, and on 2026-09-16 that put all 12 prior BMO transactions into
  production twice. `src/lib/plaid/dedupe.ts` fingerprints on
  `(posted_on, amount, description)`: an incoming row that matches an
  unclaimed row from a *prior* connection re-points that row's
  `plaid_transaction_id` and `bank_connection_id` instead of inserting, so
  its categorization and `journal_entry_id` survive the reconnect. Identical
  same-day transactions pair one-to-one.
- **Rules pre-fill; a person posts.** `bank_categorization_rules`
  ("description contains X ⇒ this kind/target", saved from the row's
  "Remember this" checkbox) are applied at sync time by both the manual path
  and the cron. `auto_post = true` rows are posted only during a board
  member's own manual sync or "Post all ready" click. The cron always passes
  `autoPost: false`: an unattended process with no human behind it fetches
  and pre-categorizes, but does not write to a tax-relevant ledger. This
  keeps #5's "every ledger write has an `auth.uid()`" literally true.
- **`bank_transactions` UPDATEs are now audited** (`tg_audit`, update only —
  inserts are still the sync writing external data). Categorization carries
  accounting weight now; #24's "closer to a cache than a record" no longer
  describes it.
- **Financial Statements (0034) did not change.** It reads
  `income_statement_lines` over the real ledger; the feed simply became how
  that ledger gets written. The page shows how many bank transactions in
  the period are not yet posted, so the reader knows what the figures leave
  out. Manual `record_payment`/`record_expense` remain for anything that
  never touches the connected bank.

**Known limits, called out rather than papered over:**

- One connection = one ledger cash account. A Plaid Item with checking +
  savings maps both to the same cash account today; `plaid_account_id` is
  persisted on every row so a per-sub-account mapping can be added without
  a re-sync.
- Fingerprint collisions across a reconnect (two genuinely identical
  transactions on one day, where the prior connection had only one) fall
  back to inserting the surplus — the safe direction.
- There is no automatic detection of "this bank transaction is the same
  event as an expense someone already recorded by hand." Posting both
  double-counts. The bank feed is the intended entry point now; the manual
  forms are for what the bank never sees.

**Speed (0046), added 2026-10-10.** Two things changed for a treasurer who
opens this tab for ten minutes a month, neither of which changes what can
reach the ledger. `bank_payee_history` is a *derived* table — one row per
payee (`bank_payee_key()`, the SQL twin of `normalizeDescription()`),
direction, and choice, with a count, a cents total and a last-seen date —
maintained only by a SECURITY DEFINER trigger on `bank_transactions` and
backfilled once in the migration. It is read-only to every role (select for
`can_read_financials`, no write policies, no audit trigger because it is a
tally of rows that are already audited) and exists so the "Recommended" chip
reads a few dozen rows instead of re-tallying every categorized transaction
on each page load. `post_bank_transactions(uuid[])` and
`unpost_bank_transactions(uuid[])` are batch wrappers that loop over the
per-row RPCs above in a sub-transaction each, returning `(id, ok, error)` per
row — "Post all ready" is one round trip instead of one per row, a failing
row is reported rather than fatal, and nothing is bypassed: every id still
goes through `post_bank_transaction()` / `unpost_bank_transaction()` with
their own authorization and accounting. `bank_transactions.rule_id` records
which saved rule pre-filled a row during sync (the column only; the sync
writes it in a later slice).

**Fewer clicks (slice B), added 2026-10-10.** Six behaviours, none of which
changes who can write the ledger. (1) Filing a row as a transfer or "Not for
the books" saves a rule for that exact description on its own — those are
never judgement calls twice — with `auto_post` false; the "Remember this"
checkbox is gone. (2) After an expense/income/dues choice the action returns
`ruleSuggestion` when `bank_payee_history` shows this is at least the second
time the payee was filed that way and no rule matches, so the client can
ask "Always file X as Y?" and call `saveCategorizationRule()`; the sync now
writes `rule_id` and auto-posts through the batch RPC. (3) The page counts
each status with head-count queries and loads one status at a time, 200
rows by default (`?limit=` up to 2,000, fetched as limit+1 so it knows
whether to offer "Load earlier"); it no longer silently truncates at 500.
(4) When a board admin opens the page and an active bank last synced more
than 12 hours ago, a sync runs *after the response* (`after()` from
`next/server`) with `autoPost: false` — a page load is not a click, so
nothing reaches the ledger from it. Home nudges when no bank has synced in
over three days. (5) A deposit whose amount matches a check/cash/other
payment recorded by hand on Dues for the recommended unit within ±10 days
is recommended as "Not for the books" with `source: 'duplicate'`, so the
same dues are not posted twice. (6) Reconnect: `isLoginRequired()` names
Plaid's sign-in-again errors; the sync marks the connection `status =
'error'` (the existing value the Home tile already reads as "needs
reconnecting", so no migration) and clears it on the next successful sync;
`createUpdateLinkToken()` opens Link in update mode and `reconnectBank()`
sets it active and syncs. The Item, its ID and its history survive, so
nothing is re-imported.

**Categorizing (slice C), added 2026-10-10.** Client-side only; the server
actions and RPCs above are unchanged. (1) Clicking a recommendation chip now
files *and posts* a settled row (`applyCategorizations` with `postNow`), with
"Save for later" beside it to file without posting; a pending row's chip
only files, and says it posts once the bank settles it. This is still a
person's click per row or per batch — nothing posts on its own. (2) "Accept
all N" posts the settled recommendations the board's own history backs;
keyword guesses are a separate, quieter "also the N guesses" link, and
pending rows are left out. (3) One searchable category picker (a combobox
grouped Expenses / Other income / Dues per unit / Transfers per cash account
/ Not for the books) replaces the three dropdowns; a pick sets kind, account
and unit together, and vendor is a second line only for an expense. (4) The
chip shows how sure it is: filled for history, outlined for a keyword guess
("a guess from the description"), warning-tinted "Already recorded · not for
the books" for a likely duplicate. (5) Posting more than ten rows at once
(Accept all, the bulk bar, Post all ready) shows a preview first: count,
money out and in, and up to three flags computed from what the page already
has — first-time payees and amounts over three times the payee's usual
(`typicalAmountCents`, which leaves an already-filed row's own amount out of
the mean). A nudge, never a block. (6) Search and range apply as you type
(`router.replace` of the same query params the page reads) with removable
chips; the Filter button is gone. (7) j/k, Enter, c, x and Escape work the
backlog from the keyboard. (8) A row filed by a rule shows a "rule" tag with
"Remove rule"; after a save, the toast asks "Always file X as Y?" when the
action returned `ruleSuggestion`. (9) Undo in the toast works for all of the
above, through `revertCategorizations` → `unpost_bank_transactions`, a
reversing entry as always.

**Layout (slice D), added 2026-10-10.** Presentation only; no action, RPC
or table changed. (1) The Transactions card header is two rows: status
pills with, at the right, "N to go" (the true head count, not the rows
loaded), a 120px progress bar and "Post N saved"; then filter & search with
"Rules · N" at its right, which opens the rules list inline — the separate
Rules card is gone. (2) Pills are All / Needs category / Ready to post /
Posted; "Ready to post" is brass-tinted while anything is saved for later;
Excluded and Retracted sit behind "More ▾", Retracted only when it has rows.
(3) "In $X · Out $Y this month" moved under the big bank total (it follows
the range when one is chosen), summed in TypeScript from the rows RLS
returns for that bounded period. (4) A board member can click anywhere on
an editable row to open or close its form; below the sm breakpoint each row
is a card made from the same `<tr>`/`<td>` elements with flex ordering, so
there is one row to maintain. (5) "Showing the latest N of M · Load earlier"
is a centered line under the table. (6) A bank that wants a fresh sign-in
has that one sentence and the Reconnect button in place of its button row,
and the same sentence tops the Transactions card as a bad-status Answer.

**Review fixes, added 2026-10-10.** Corrections to the four slices above,
each the simpler of the options on the table. (1) *No rule is saved without
a yes.* Slice B's "transfers and Not for the books are remembered on their
own" is withdrawn: it turned the duplicate guard (a one-deposit fact) and the
`x` key into permanent substring rules, and Undo could not take them back.
Instead the "Always file X as Y?" question now covers every kind, asked only
from the form after the second filing of a payee; chips, `x` and
"Post all recommended" never create a rule. (2) Rules are stored and matched
on the payee key (`normalizeDescription`, the same key as
`bank_payee_history`), so a rule made from "COMED 8841 10/03" fires on next
month's "COMED 8841 11/03"; a pattern that normalizes to under three letters
never matches. (3) A duplicate chip files that row alone, never its
same-payee siblings. (4) A hand categorization clears `excluded_at` (when
leaving Not for the books) and `rule_id`; undo restores both. (5) "Post N
saved", its preview gate and `postAllReady()` all use the same unfiltered set.
(6) The auto-sync runs only on the landing render (no search, filter, sort or
limit params) and not again within ten minutes per server instance; the bank
card says to reload to see the result. Plaid balances are remembered per
connection for ten minutes per instance, forgotten by Sync now and Reconnect.
(7) `applyCategorizations` groups rows by choice into one UPDATE each.
(8) `MAX_LIMIT` is 1,000 (hosted Supabase's max_rows) and "more rows exist"
comes from the head count, not an extra row. (9) One reconnect notice (the
bank card's), worded for a non-admin as "needs a board admin to sign in
again". (10) Words: the state is "Not for the books" everywhere (pill, filter,
buttons "Keep out of the books"); the bulk button is "Post all N recommended";
toasts count what was actually posted ("2 posted · 1 couldn't be posted
yet"); after yes to a rule the toast says only that, with no Undo. (11) A row
click opens its form but never closes it, so a second tap on a phone cannot
discard a half-made pick. (12) 0047 drops the redundant
`bank_payee_history_lookup_idx`.

## 30. Access reviews, automated deprovisioning, and personal-data redaction — including the one path that edits the audit log

*Decided: Doug, 2026-09-26. Plaid's security review (submitted the same
day) came back with eight attestations due 2027-03-27. Doug asked for
everything buildable to be built rather than attested to on paper.*

Three mechanisms, all in migration 0037:

- **Access reviews are recorded, not asserted.** `record_access_review()`
  writes an append-only `access_reviews` row (no insert/update/delete
  policy for any role) holding a snapshot of every active grant. The home
  page raises "Access review" for board admins 90 calendar days after the
  last one — calendar days specifically, because 90×24h drifts across a DST
  change and displayed the wrong date in the first version.
- **Deprovisioning is automatic where the facts are unambiguous.**
  `deprovision_stale_access()` revokes an `owner` grant once that person's
  last ownership record has ended, and records the revocation of grants
  past `expires_on`. It deliberately does **not** revoke owners who have
  never had an ownership record — an invite redeemed before the board
  records the sale is pending access, and guessing wrong there locks a real
  owner out. It runs daily from the cron route (extending #28's single
  service-role path to one more narrow task; `role_grants` is not the
  ledger, so #29's "the cron never writes the books" still holds) and at
  the start of every access review. System revocations leave `revoked_by`
  null.
- **Personal data can actually be removed.** `redact_person()` clears a
  former member's name, email, phone, mailing address, and login link,
  keeping the row (ownership and payment history reference it) as "Former
  member". Refused while the person holds any active grant or current
  ownership, and on the caller's own record.

**The exception to `CLAUDE.md` invariant #7 (append-only audit log).** `redact_person()` also
scrubs those same fields out of `audit_log.before_data`/`after_data` for
that person's `persons` rows and for `invites` rows carrying their email.
Without that, a "deletion" leaves the deleted data in the one table
designed to keep everything forever. The exception is as narrow as it can
be: one SECURITY DEFINER function, board_admin only, touching only named
personal-data keys, on rows about that one person. The events survive —
who changed what and when — and so does the redaction itself (the
`persons` update it performs is audited, with the removed values scrubbed).
Every other role and path still has no way to modify the audit log.

**How to apply:**

- Anything new that stores a person's personal data must either reference
  `persons` (and so be covered here) or be added to `redact_person()`.
- A new audited table that copies personal fields into its rows needs its
  audit rows added to the scrub, or the deletion is incomplete.
- Financial records are never redacted or deleted while an association is
  active; retention is in `docs/SECURITY_POLICY.md` §9.

---

## 31. A platform-admin role for records shared by every association

**Decided 2026-09-30 by Doug**, while building Insurance "Get quotes" and the
Taxes form templates (docs/reference/build-prompt-budget-contractors-insurance-taxes.md).

Some records belong to no association: the insurance brokers quote
requests go to, and (Part 4) the official IRS/Illinois form templates and
their field maps. No `board_admin` should be able to edit what every other
association relies on, so there is one role above it:

- `platform_admins(user_id)` plus `is_platform_admin()` (SECURITY DEFINER,
  pinned search_path). The table has RLS on and **no policies** — nobody
  reads or writes it through the API; it's consulted only by the function.
- Global tables (`insurance_partners`, later `tax_form_templates`) are
  readable as needed by boards and writable only when `is_platform_admin()`.
  They're listed as deliberate exceptions in the association-scoping lint
  (`tests/db/migrations.test.ts`) and are not on `tg_audit()`, whose log is
  per association.
- **Ships with no rows.** The migration hardcodes nobody: Doug's account has
  a different email in each environment (`doug.smart6@gmail.com` on
  dev/staging, `doug@dscollective.io` on production). Each environment's row
  is added by hand:

  ```sql
  insert into public.platform_admins (user_id, note)
  select id, 'Doug' from auth.users where email = '<that environment''s email>';
  ```

**Related choices made in the same build:**

- **Quote requests are mailto drafts**, not sent by Walkup — same as
  contractor emails. Walkup still has no email-sending service. A request is
  a `draft` until the board opens it in their email app and marks it sent;
  the database refuses `sent` without a `sent_at`.
- **Google Places** ("Find a contractor") sends Google the building's street
  address and the trade searched, server-side only. Hidden entirely until
  `GOOGLE_PLACES_KEY` is set. Listed in the privacy policy.
- **Contractor reviews are board-only.** Owners still can't read `vendors`
  (W-9 and tax-ID data live there).

**How to apply:**

- A new table with no `association_id` needs a reason to be global, a
  platform-admin-only write policy, and an entry in the scoping lint.
- Never grant `platform_admins` rows from app code or a migration.

---

## 32. Taxes: determination, official forms, and income classification

**Decided 2026-09-30** (Doug chose the classification approach; the rest follows
the Taxes prompt adapted in docs/reference/build-prompt-budget-contractors-insurance-taxes.md).

- **Income classification is pre-filled, confirmed once.** The seed chart
  (0005) sets `is_exempt_function_income` per account — which is classifying
  by name, and the prompt forbids relying on that. The flags and their CHECK
  constraints keep their meaning; each income account with activity now needs
  a board member to confirm it once (`accounts.tax_classification_confirmed_at`,
  via `confirm_income_classification()` only). Until every one is confirmed,
  1120-H is `ask_cpa`: "Some income isn't classified yet."
- **Thresholds stay in `tax_parameters`**, cited by source URL and shown as
  unverified until someone sets `verified_on`. The one hardcoded `600`
  fallback on the tax page is gone; a missing threshold now says "ask your CPA".
- **1099-NEC is calendar-year** (`vendor_1099_calendar_totals`). January and
  February look at the year just ended.
- **Due dates come from rule strings on verified templates** (`lib/tax/due-rules`,
  e.g. `FY_END + 4 MONTHS, DAY 15`), each with a citation. Home's "Coming up"
  keeps its built-in estimates, labeled unverified, until a verified template
  replaces them.
- **Illinois:** IL-1120 is always `ask_cpa`; the SOS annual report is `ask_cpa`
  until a verified template records its due rule.
- **Official PDFs only, verified by a person.** `tax_form_templates` is global
  (DECISIONS #31), ships empty, accepts only https irs.gov / tax.illinois.gov /
  ilsos.gov sources, and can't be active until verified. Every mapped field
  cites its instructions line; unmapped fields print blank. Recipient TINs are
  never filled (last four only, #4). Templates live in the private
  `tax-templates` bucket, not the per-association Document Hub; filled packets
  go in each association's hub, linked to the form.
- **No scheduled re-fetch job.** The prompt's January job would need the
  service role, and #28 keeps that exception to one file. Instead the admin
  page prompts each January and "Check active forms for updates" re-downloads
  and checksums them as the admin; a changed file becomes a new inactive
  template, never an automatic switch.
- **No filing, no advice.** Exports are a signable packet (cover sheet +
  flattened official form) and a CPA packet (editable PDF + provenance
  worksheet). "Mark as filed" records a date and optional proof, and locks the
  1120-H figures (0022).

---

## 33. Taxes: links registry, suggested templates, accountant handoff, deadlines

**Decided 2026-10-11** — Doug set the direction (the four goals in
docs/reference/build-prompt-tax-center-v2.md §0: show the official links the
building needs, auto-fill the forms, draft the email to the accountant, remind
the board when things are due); Claude settled the details below from a pass
over the code and the official IRS and Illinois pages, all retrieved that same
day. Amends #32; where this entry and that spec disagree, this entry wins.

The problem #32 left: dev and production both still had **zero**
`tax_form_templates`, so a board opening the Taxes tab saw no official link,
no due date and no way to hand figures to a CPA — the template gate, which
exists for anything Walkup *fills*, was also gating things that never needed
it. Every piece below keeps that gate exactly where it was (a person verifies
and activates; nothing in this build sets `active`, `verified_at` or
`verified_on` from code) and gives the board something honest on day one
without it. The honesty rule is the same one `tax_parameters` has lived under
since 0005: a link, a date or a threshold Walkup *retrieved* is shown as
"retrieved 2026-10-11 · not yet checked by a person" until a person checks
it, and anything Walkup can't source reads "ask your CPA" — never a guess,
and never "verified by Walkup".

- **Official links are a registry, retrieved and dated.** `tax_form_links`
  (global, #31: any signed-in user reads, only `is_platform_admin()` writes,
  not on `tg_audit()`, listed in the scoping lint) ships seeded with the 19
  URLs research opened on 2026-10-11 — IRS "About Form …" pages,
  instructions, the W-9, IRIS, the paper-form order page, the Illinois DOR
  pages and the ILSOS annual-report portal and statute — every row
  `retrieved_on '2026-10-11'`, `verified_at null`. A platform admin's "I
  opened this and it's current" sets `verified_at`; "Check all links" only
  records `'200'`, `'blocked'` or `'error: …'` and is never a verification
  (ilsos.gov refuses non-browser clients, so its rows stay "couldn't be
  checked automatically" until a person opens them). A link checked more
  than 12 months ago reads "last checked over a year ago". Board-facing
  "latest" links are the About pages, which stay current; pinned PDFs exist
  only for the fill template. A verified active template's `source_url` /
  `instructions_url` outranks the registry for that form and year. Only
  https URLs on irs.gov, illinois.gov, ilsos.gov or ilga.gov (any subdomain)
  are accepted, by CHECK and by `isOfficialLinkUrl()`.
- **Day-one autofill comes from a suggested registry in code, still gated by
  a person.** `src/lib/tax/suggested/` carries cited field maps authored
  against the real 2025 Form 1120-H (49 entries, the full calculated chain
  8 → 16 → 17 → 19 → 20 → 22 → 23g → 24/25) and the Rev. December 2026
  1099-NEC (13 Copy B entries), plus three link-only entries. The admin's
  one-click `applySuggestedTemplate()` fetches the pinned PDF through the
  existing `fetchOfficialPdf` → `storeTemplate` path and **refuses** to
  apply the map unless the file's sha256 equals `authoredAgainstSha256` and
  its title equals `expectedTitle` (otherwise the template is stored
  inactive with a note and no map); the map is validated exactly as
  `saveFieldMap` validates a hand-entered one. `tax_form_templates` still
  ships with zero rows, and the admin still opens the labeled preview and
  clicks "Verify and activate". The IRS PDFs carry no field tooltips, so
  the name → line mapping was corroborated by widget geometry on the
  labeled render, not printed captions — the preview *is* the human check.
  Citations follow the official headings rather than the spec's shorthand:
  the 1099-NEC due rule cites "Reminders — Filing dates" (IRC 6071(c)) plus
  General Instructions Part C (i1099mec has no "When To File" heading); its
  filing citation adds Part E (where "Copy A printed from the IRS website
  can't be filed" actually lives; Part O is penalties); the IL-1120 note
  records the extension as 7 months (8 for June-30 year ends) per the DOR
  due-date page and says "Ask your CPA what to attach" because the DOR
  answer page does not mention attaching the 1120-H. Each entry's `notes`
  lists the boxes left blank on purpose, for the admin page.
- **Link-only templates** (`kind = 'link_only'`, no PDF; CHECK
  `tax_form_templates_pdf_has_file` ties `storage_path`/`sha256` to the
  kind) carry a cited due rule, filing instructions and notes for the forms
  Walkup never fills: the Illinois SOS annual report, IL-1120 and Form 1096.
  Same verify/activate gate. `tax_forms.template_id` points at a link-only
  template too — rules without fields — so "no PDF template" in code is
  `template.kind !== 'pdf'`, not a null id.
- **No template is never a dead end.** The worksheet always carries the
  figures from the records (`figuresPack`: association, the five 1120-H
  figures with transaction counts, non-exempt income by account, the two
  tests, the provisional estimate, and the contractor for a 1099 — no TIN;
  the EIN appears in the worksheet file and never in an email body), the
  official link is one click away, "Send to your accountant" works, and a
  form with nothing to confirm in Walkup can be **marked filed by hand**.
- **1120-H is an election, not "Required".** When both tests pass the
  determination is the new value `eligible`: "You qualify — elect it by
  filing. Ask your CPA whether 1120-H or Form 1120 is better this year."
  `likely_required` stays for Form 1120 when a test fails; the
  `determination` CHECK widens accordingly.
- **Form 1096 turns on a stored answer**, never "optional":
  `associations.information_returns_filing` — `paper` → required,
  `electronic` → not_required, null → ask_cpa ("Tell Walkup how you file
  1099s with the IRS, or ask your CPA") — and it appears only when at
  least one 1099 is determined. Beside the chooser: Copy A and Form 1096
  printed from the IRS website can't be filed.
- **1099-NEC exports are recipient copies only.** `include_pages [4, 5, 6]`
  (Copy B, the recipient instructions, Copy 2); Copy 2 is filled by
  mirroring Copy B at export (`mirror_json`); Copy A and Form 1096 are
  never produced; the cover says to file through IRIS or on official
  forms; the contractor's TIN prints blank by design (#4) and the map has
  no field for it.
- **Thresholds and rates resolve as of the period, half-open.** The $600
  `form_1099_nec_threshold` row now ends `2026-01-01` and a **$2,000** row
  starts there — `verified_on null`, cited to the Rev. December 2026
  instructions and P.L. 119-21 §70433, with a note that the amount is
  inflation-indexed from 2027 (add a new row when the IRS publishes it;
  never edit this one). Readers resolve the 1099 threshold **as of Dec 31
  of the payment year** and the 1120-H parameters **as of the fiscal year
  end**, with `effective_from <= date and (effective_to is null or
  effective_to > date)` — the closed interval the old code used matched
  both rows on exactly 2026-01-01. In code that is `parametersAsOf()` /
  `resolveParameters()` in src/app/tax/data.ts (keys starting `form_1099`
  by payment year, everything else by fiscal year end; determine.ts gets
  the resolved list and does no date filtering). In SQL,
  `compute_and_save_tax_filing()` is re-created with the same figures,
  provenance rows and arithmetic as 0022/0024 but `v_as_of =
  fiscal_years.ends_on`; each `parameters_snapshot` element now carries
  `"as_of"` (filings saved before 0048 lack it — treat it as optional),
  and the fiscal-year lookup is scoped to the association and raises
  `P0002` 'fiscal year not found for this association' instead of saving a
  filing against another building's year. `verify_tax_parameter(uuid)`
  (platform admin) is the only way `verified_on` gets set.
- **The accountant is a `persons` row** — `associations.accountant_person_id`
  plus `accountant_firm`, set through `set_accountant(assoc, person, firm)`,
  which any board member may call (it is a contact, not an access grant; a
  null person clears both columns). A BEFORE trigger refuses a person from
  another association (42501), and `redact_person()` refuses while the
  person is the accountant ("choose another accountant first"). This is
  independent of the expiring `accountant` role grant; "Give them read
  access to the books" stays a separate link.
- **The handoff is a mailto draft plus a recorded "sent".** Three drafts
  (`1120h`, `1099`, `heads_up`), each under 1,800 characters so the URL
  opens in every mail client, every figure named with its checked /
  not-yet-checked state, the due date as verified-with-citation /
  "estimated — please confirm" / "not on file — can you confirm it?", and
  no EIN, TIN or account number anywhere (`scrubIdentifiers()` runs over
  the whole body and subject). A draft cannot carry attachments, so the
  panel orders the downloads first and the body names the files. "Mark as
  sent" writes `sent_to_accountant_at`, `sent_to_accountant_by` (the CHECK
  needs both in one write) and `sent_snapshot_json`: subject, attachment
  filenames, the figures in cents, the as-of dates and the accountant's
  **person id** — and the body with its greeting and sign-off lines
  replaced by "[greeting removed]" / "[sender removed]", so no person's
  name is stored outside `persons` (#30: `tax_forms` is audited and
  `redact_person()` does not scrub this column, so the column must never
  hold a name).
- **Reminders come from one pure module**, `src/lib/tax/deadlines.ts`,
  read by the Taxes tab, Home's "Coming up", the Next-filing tile, the
  urgent items and the `.ics` download, so they can't disagree. A date
  comes from exactly one of three places and says which: a verified active
  template's cited rule (`verified`), the built-in estimate (`estimated`,
  always with "Estimated — not yet checked against this year's
  instructions."), or nothing (`none`, "ask your CPA"). The estimates:
  1120-H and IL-1120 = the 15th of the 4th month after the fiscal year end,
  and **none** for a June-30 year end (the IRS carves that case out — 3rd
  month — so Walkup doesn't guess); 1099-NEC and 1096 = Jan 31 after the
  payment year; the Illinois annual report = the **last day of the month
  before the anniversary month** (805 ILCS 105/114.10 says within the 60
  days before that month; the earlier month-end replaces the old
  anniversary-date estimate because it is the safer one; a January
  anniversary means Dec 31 of the prior year; no incorporation date → none,
  "add it in Building Info"); Form 1120 = none, since no rule is sourced.
  The due-rule grammar gains `INCORPORATION_ANNIVERSARY_MONTH - 1 MONTHS,
  DAY LAST` for the verified version of that rule. An overdue deadline
  stays for 120 days, then its next instance replaces it; milestones are
  "send to your accountant" at due − 60 days while an accountant is set
  and nothing has been sent, else "start" at due − 45 days. Home builds a
  light outcome list from its own queries and never calls
  `loadTaxContext`. Delivery is in-app, an RFC 5545 `.ics` with alarms
  (−30/−7 days, plus −60 for the returns; estimated dates are `TENTATIVE`
  and say "(estimated)"), and mailto drafts ("Send the dates to the board"
  goes to the other current board members). No cron, no service role (#28).
- **The filing year is the one whose return is next to file.**
  `filingYearFor()`: the newest fiscal year that has ended within the last
  12 months and whose 1120-H is neither filed nor locked; else the year
  containing today; else the newest. `?fy=` overrides on the tab. Autofill
  and the exports always load the context for the **form's own** fiscal
  year or payment year, so last year's form never fills from this year's
  books.
- **One "filed".** `markFormFiled` on the form page is allowed when the
  form is `ready_to_sign` **or** when there is no PDF template and no
  lines (nothing to confirm in Walkup — filed by hand or by the
  accountant). For the 1120-H it saves the year's figures
  (`compute_and_save_tax_filing`) when no `tax_filings` row exists and
  locks them (`lock_tax_filing`) in the same step. The tab's FilingStatus
  keeps "Save this year's figures" only; `markTaxFilingFiled` is gone.
- **The editable PDF for a CPA opens with a one-page draft cover** —
  "Draft from Walkup — figures not yet confirmed by the board. Not the
  official filing." — while the form is `draft`/`in_review`. It is
  prepended *inside* the form's own document (`prependCover`), because
  copying pages into a new document drops the AcroForm and the "editable"
  packet would have no fields. The signable packet is unchanged (cover +
  flattened form).
- **`is_platform_admin()` now also requires `session_is_aal2()`.** A
  password-only session must not be able to change what every
  association's tax pages read from. The admin page already runs behind
  the MFA proxy; this closes the database side.
- **Autofill details that changed with the maps.** A `calculated` line
  reads a manual operand from what the person has `entered` (a line they
  chose to leave blank counts as 0 — a blank money line on a tax form
  means zero), is stored auto-confirmed (derived figures need no click),
  and always takes the fresh value on refresh. Map entries may carry
  `kind`, `review` (confidence capped), `zeroOk` ("Enter 0") and `hint`;
  the settings vocabulary gains the US-formatted incorporation date, the
  three non-calendar fiscal-year header boxes and the form's tax year.

**Related choices made in the same build:**

- `set_tax_filing_settings(assoc, method, file_number)` writes **both**
  settings on every call (null method = "not yet answered"; the file
  number is trimmed, empty → null). The two controls on the tab submit
  separately, so `setFilingSettings` reads the untouched column's current
  value and passes it through. Known to be a slightly fragile shape; if it
  bites, a 0049 can split it into one RPC per setting.
- Form 1096 produces a deadline only when the answer is `paper`; an
  unanswered question is "ask your CPA" on the card, not a date on the
  calendar.
- Non-Illinois buildings (production has one in NH) get an honest "Walkup
  only knows Illinois' state filings so far — ask your CPA which {state}
  filings apply", and the federal forms still show. IL-1120 stays
  `ask_cpa` as a determination; it now also carries a date and a note once
  a template records them.
- `revision_title` (the PDF's own title) is captured at fetch; the
  January "Check active forms for updates" compares titles and says
  "probably next year's form — set its tax year by hand" rather than
  guessing. `storeTemplate` no longer upserts.
- `tax_forms` is linkable from the Document Hub (`LINKABLE_TABLES`).
- 1099 "Ask for a W-9" is a mailto to the contractor with the registry's
  W-9 link. The W-9 itself is still never a template.

**Still open — a CPA has reviewed none of this (open question A).** Every
number, date and link above is what the official pages said on 2026-10-11,
labeled "not yet checked" in-app; the $2,000 threshold, the 19 links, every
due rule and every line of both field maps are owed a person's check (the
admin page) and a CPA's review before anyone files. Smaller items, recorded
so they aren't lost: the tax year for a non-calendar fiscal year is taken
from the year the fiscal year *ends* in, while IRS form years follow the
year a tax year *begins* in — the header boxes fill correctly either way,
but template lookup by `tax_year` should be checked with a CPA before a
July–June building relies on it; line 19 prints 0 when line 17 is below the
$100 deduction (`max0`), which a CPA should confirm; the 1099-NEC "For
calendar year" box takes the four-digit year — confirm against the labeled
preview at Verify and activate; whether IL-1120 must have the 1120-H
attached could not be sourced from tax.illinois.gov; 805 ILCS 105/114.10
could not be re-fetched (ilga.gov TLS error) and stands as recorded; a
verified SOS template date can never read as overdue, because `dueDate()`
returns the next occurrence; after 120 days an unfiled form's deadline rolls
to the next tax year, so a stale year's card finds no deadline by key and
reads "Due date not on file — ask your CPA"; and migration 0048 was written
and tested against PGlite but not yet applied to any Supabase project.

**How to apply:**

- Nothing in code sets `tax_form_templates.active` / `verified_at`,
  `tax_form_links.verified_at` or `tax_parameters.verified_on`. A person
  clicks; the RPCs that record the click require a platform admin at AAL2.
- Every tax date, threshold and link a view shows carries its source and
  its checked / not-yet-checked state, in words a board member reads.
  Unsourced means "ask your CPA" — don't add an estimate without a cited
  rule (the June-30 year end is the standing example). Never "verified by
  Walkup".
- Resolve `tax_parameters` as of the period with the half-open range —
  `parametersAsOf()` in TS, `effective_to > v_as_of` in SQL — never "as of
  today", and never pass every row to something that picks the first by
  key. A changed amount is a new row with a new `effective_from`; the old
  row gets an `effective_to`.
- Anything that needs a due date reads `deadlines.ts`; don't compute dates
  anywhere else. Dates stay ISO strings end to end — no `Date` arithmetic,
  no UTC/local mixing (`todayIso` from lib/dates, not `toISOString()`).
- Anything that stores email text or a draft strips the names, runs
  `scrubIdentifiers()`, and references people by `persons` id (#30).
  Nothing is ever sent by Walkup: every email is a mailto draft the
  person opens, and the UI says so under the button.
- Recipient TINs are never stored, filled or mirrored (#4). A new 1099 map
  entry is refused by the tests if it names `f2_11` or any Copy A / Copy 1
  field.
- Applying 0048: dev/staging now, production on "General Kenobi". No
  backfill. Afterwards the admin runs "Set up from Walkup's suggestions"
  for 1120-H 2025 and 1099-NEC 2026, opens each labeled preview, verifies
  and activates; opens and confirms the links; and marks the rules checked
  only once confirmed against the instructions — both threshold rows
  reading "not yet checked" after the migration is correct, not a bug.
- Adding a suggested map for a new revision: author it against the pinned
  PDF, record its sha256 and title, cite the printed line and the
  instructions heading (only headings that exist — none invented), list
  the deliberately blank boxes in `notes`, and let `applySuggestedTemplate`
  refuse any file that doesn't match byte for byte.

---

## 34. The landing page: a signed-out waitlist, and one place for site facts

**Decided 2026-10-14 by Doug** (approving Claude's recommendations on the landing-page pass).

- **Other-states waitlist (0049).** Visitors outside Illinois can leave an
  email and their state. `state_waitlist` is global (no association), RLS on
  with no policies. The only way in is `join_state_waitlist()`, the single
  SECURITY DEFINER function callable by `anon`: it validates, ignores repeats
  of the same email + state (so it can't reveal who signed up), and caps
  sign-ups at 5 an hour per hashed IP and 200 an hour in total. The IP is
  never stored, only SHA-256(IP + date). Both lint tests in
  `tests/db/migrations.test.ts` list it as their one exception.
- **Why not stricter.** There is no service role outside the cron (#28), so
  a signed-out write has to go through a function `anon` can call, and anyone
  holding the public key can call it directly with any hash. The per-IP cap
  only slows the site's own form; the hourly total is the real ceiling.
  Per-visitor limits that can't be bypassed belong in a Vercel Firewall rule.
- **Site facts live in `src/lib/site-config.ts`**: contact email, booking
  link, legal entity, founder photo, testimonial, plan prices, the FAQ (which
  also feeds the FAQPage structured data), and `DUES_PAYMENTS_ENABLED`
  (false: Walkup never touches money, #22/#24).
- **Canonical host is `https://www.walkuphoa.com`**, matching Vercel's 308
  from the bare domain.
- **No testimonials or founder photo until real ones exist**; placeholders
  never render (`TODO(doug)` in the config).

**How to apply:**

- A new signed-out write needs the same shape (one narrow function, a hard
  hourly ceiling, a lint exception with a reason, a privacy-policy line) and a
  new decision.
- Reading the waitlist is by SQL as a platform admin; removal on request is a
  hand delete.

*(2026-10-14: two further anon functions, the unsubscribe pair, are covered
by #36.)*

---

## 35. Insurance and Repairs overhaul: what Walkup may do with AI, the web and drafts

**Decided 2026-10-14 by Claude on Doug's behalf** ("a complete overhaul of how
the insurance marketplace and the repairs and upkeep sections work … bypass
anything that requires my input but try to do everything"). Full brief:
`docs/specs/insurance-repairs-overhaul.md`; detail in
`docs/specs/foundation-spec.md`, `insurance-spec.md` and `repairs-spec.md`.
**Status:** built, not yet applied to production (migrations 0051 to 0053 wait
for "General Kenobi"). Doug to confirm, and one line below needs his decision.

**The eleven decisions (brief §1):**

1. **"Marketplace" is allowed; brokering is still not.** Doug asked for an
   insurance marketplace by name, so the earlier ban on the word goes. #22's
   "no brokering" holds in substance: Walkup informs, organises and drafts; it
   never places a policy, never says "buy X", never quotes a price it wasn't
   given, never presents an opinion as advice. Every insurer or agency shown
   is *found*, with its sources linked, not endorsed. Copy says "found",
   "worth asking about", "commonly carried"; never "best", "you should" or
   "we recommend".
2. **The coverage check reports cited findings, not advice.** Each finding
   has a basis: `statute` (the Illinois Condominium Property Act, quoted and
   linked to ilga.gov, with a `verified_on` date in code), `your_documents`
   (the declaration's insurance article as the board recorded it),
   `common_practice` (labelled as such, phrased as a question for the agent)
   or `your_data` (for example a limit below the board's own replacement-cost
   estimate). No statute text from memory: what couldn't be verified on the
   web ships as `common_practice` wording.
3. **Prices are never invented.** "Less expensive" is served by the
   building's own premium history, a comparison of quotes the board actually
   received, and prompts to get more. A published fact (such as an AM Best
   rating) shows only when the cited source text contains it.
4. **Web research goes through Anthropic's web search, server-side only.**
   What leaves Walkup: city, state, ZIP code, unit count, stories, year built,
   construction type, coverage types, and the kind of work (with a phrase
   from Walkup's fixed repair vocabulary, (h) below). Never owner names,
   emails, phone numbers, unit numbers, financial figures or policy numbers.
   The privacy page and the security page list Anthropic.
5. **Anti-fabrication is enforced in code, not just in prompts.** A web-found
   provider or contractor is kept only if its website or source URL is among
   the URLs the search tool actually returned in that response. A phone,
   email or rating is kept only if it appears (normalised) in the cited text;
   otherwise it is dropped and the UI says "see their website". Results keep
   their source URLs and `fetched_at`.
6. **Contractor recommendations are allowed and ranked transparently**, with
   the reasons shown (trade, distance, rating with review count, the board's
   history, insured or licensed on file). Ratings are review-count weighted
   (Bayesian), so 5.0 from one review doesn't outrank 4.8 from 900. Google
   Places when `GOOGLE_PLACES_KEY` is set; web research otherwise and as well.
7. **Insurance documents may be read natively (PDF or image) when they have
   no text layer.** A narrow exception to #25, only for documents filed as
   insurance declarations or quotes (a declarations page carries no personal
   tax IDs). Everything the model returns passes through `redactTaxIds()`
   before storage, so #4 and #25's invariant holds in the database.
   Text-layer PDFs keep the redact-before-prompt path.
8. **Nothing is sent automatically (#22).** Every email (broker, agent,
   contractor, owner notice) is a draft the board edits, opens in its own mail
   app (`mailto:`, with copy-to-clipboard for long bodies) and marks as sent.
   Model-written drafts use structured facts only and are always shown first.
9. **Owners get a real view.** Their own and shared problems with photos,
   history, the visit date and the contractor's name; and the board's
   published "what the master policy means for you" summary. Owners still
   never read `vendors` or `insurance_*` directly: narrow SECURITY DEFINER
   functions return only the published fields.
10. **AI usage is metered.** Every model call is claimed and logged in
    `ai_calls` (no prompt or answer content) and daily per-association limits
    are enforced in the database before the call. Results are cached (market
    research 30 days, contractor web search 7 days, Google Places 24 hours).
11. **Model:** new code calls `claude-opus-5-5` with adaptive thinking, an
    explicit effort, and the server-side refusal fallback where the SDK
    supports it. `classify.ts` stays as it was except where this build had to
    touch it.

**For Doug to decide:** whether Walkup states that it takes no referral fees
from the brokers and agencies it lists. It is **not stated anywhere in the app**
until you decide; the Marketplace says only that Walkup "isn't an insurance
broker and doesn't rank companies".

**Foundation (migration 0051):**

- **Direct uploads.** Files go browser → Storage with a signed upload URL,
  then a second action registers the `documents` row (type re-checked from the
  stored bytes, checksum dedupe, size). Pending objects are readable and
  deletable only by the person who uploaded them (`owner_id`), and a path that
  is already registered can't be uploaded over. `serverActions.bodySizeLimit`
  is 4 MB as a safety net.
- **The AI quota lives in the database.** `claim_ai_call` (under an advisory
  lock, in-flight rows counted) runs before every model call and
  `finish_ai_call` after it, so concurrent requests can't exceed the limit;
  non-board callers may claim only `ticket_triage`, capped per person per day.
- **Owner ticket photos** go through `attach_ticket_photo`, which checks the
  stored object's owner, size and type before inserting the `documents` and
  `document_links` rows (audience pinned to the ticket's unit, or all owners
  for a shared-area problem). Owners can remove their own photos from their
  own open problems (`remove_ticket_photo`); dedupe never links a document the
  caller can't see or whose audience differs.
- **`document_links` has a same-association guard trigger**, so no link can
  join rows from two associations.

**Insurance v2 specifics (migration 0052):**

- (a) Enum values added in 0052 can't be used inside that migration, so slug
  lists there are `text[]`.
- (b) `insurance_document_reads` holds model output already passed through
  `redactTaxIds()`; 9-digit policy numbers are therefore removed and the UI
  asks for them.
- (c) Insurance emails are drafted with placeholders, so the model never sees
  names, numbers or board-typed text.
- (d) Statute citations live in `src/lib/insurance/statute.ts` with
  `verifiedOn` (`STATUTE_VERIFIED_ON`); re-verify when the Act is amended. Amendments to Sections 18, 18.4, 18.12 and 22.1 take effect
  2027-01-01 (`NEXT_REVERIFY` = 2027-01-02): re-read 18.4(f) and 22.1(a)(7).
- (e) The Common Interest Community Association Act does not apply to
  condominiums (765 ILCS 160/1-5); the check cites the Condominium Property
  Act only.
- (f) `replaced_at` no longer means "not current"; status is computed by
  `policyStatus()` (a renewal recorded early keeps the old policy active until
  the new one starts). Home, the setup guide and Building Info all read it.
- (g) Archiving and deleting insurance policies is `board_admin` only; board
  members import, edit, renew and record the agent's answers.
- (h) Statute checks and Illinois copy run only when `state_code = 'IL'`.
- (i) Provenance for read values is rebuilt by the save RPC from the stored,
  redacted read; clients never send snippets or pages.
- (j) Quote PDFs from outside agencies never auto-fill: every figure needs a
  click (prompt-injection defence).
- (k) Board members may set year built, construction, stories and roof year
  through `update_insurance_building_basics`; the address stays admin-only.
- (l) Insurance imports `toCents`/`fromCents` from `src/lib/tax/form1120h.ts`,
  as `src/lib/money/*` does, until those move to `src/lib/money/cents.ts`.

**Repairs and upkeep (migration 0053):**

- (a) Ticket visibility requires membership and has one definition,
  `ticket_visible_to_caller`, used by both `tickets_select` and
  `can_see_ticket()` (fixes the cross-association ticket leak and comment
  injection in `docs/security/ATTACK-REPORT-1.md` findings 1 to 3). Owners
  read the timeline, roles, photos, the contractor's name and emergency info
  through narrow functions.
- (b) Reporter, note author and every creation timestamp come from the server
  (`current_person_id`, `now()`); 0053 repaired legacy reporters and authors
  from the audit log and deleted cross-association comments.
- (c) Board-only ticket fields live in `ticket_board_details` (financial
  readers only); owners never receive cost, assignee, target date, payment
  link or AI output.
- (d) Contractor recommendations are ranked with the formula in repairs-spec
  4.11 and shown with reasons; web results are kept only when verified against
  the search response, with contact details and ratings only from the
  business's own site or a passage that names it.
- (e) Emails to contractors and owners are deterministic templates, not
  model-written.
- (f) Seasonal upkeep is due at month end and follows the anchor rule in
  repairs-spec 3.7.
- (g) Triage never decides safety: emergency guidance is static, fires only
  when the reporter confirms it is happening now, and a model-detected
  emergency is a suggestion the board accepts or dismisses.
- (h) **Amends #31.** Google may receive, besides the building's street
  address and the trade query, a search phrase of at most five words drawn
  only from Walkup's fixed repair vocabulary (`REPAIR_VOCABULARY`), and only
  after a board member has seen it and chosen `Use it`. The same rule governs
  what the web search receives.
- (i) Deletes in Repairs are `board_admin` only, including contractor notes
  and reviews (tightening 0040's author delete); board members edit their own.
- (j) The accountant is read-only in Repairs: no tickets, notes or photos.
- (k) Accepting a quote chooses a contractor; the problem is "being worked
  on" only after the go-ahead is marked sent or the board says so.
- (l) Walkup doesn't notify anyone about a report; the report confirmation
  says so and shows the board contacts the board chose to list.
- (m) Web contractor search runs in the background on the board's request
  (Google runs on page load); caches follow decision 10 (Google 24 hours, web
  7 days).

**Integration choices (Home, sidebar, documents):**

- Home's "Worth a minute today" now carries Repairs (emergencies, possible
  emergencies, urgent, past target date, overdue upkeep, expired contractor
  paperwork), Insurance's own to-dos (reads to review or that failed, owner
  requests for proof, a stale owner summary) and searches that finished in
  the background in the last 24 hours. The insurance renewal nudge follows
  each policy's own `renewal_reminder_days`, and a policy whose renewal is
  saved gets no "get quotes" nudge. Quote follow-ups and expiries are computed
  on each render (no cron, #28).
- The Repairs & Upkeep sidebar badge counts, for the board, urgent and
  emergency problems, undismissed AI-suggested emergencies, someone else's
  reports since the last Repairs visit, and overdue upkeep; for owners,
  updates on their own problems since they last looked and fixes waiting for
  them to confirm. Owners and the accountant see the nav item as "Insurance";
  the board sees "Insurance Marketplace".
- A document a person filed as Insurance is not sent to the classifier at all
  (its text is kept; Insurance's own reader runs when the board asks), the old
  second "declarations" read in the document pipeline is gone, and neither a
  filing rule nor the model ever changes a category a person chose.

**How to apply:**

- New AI features: a new `AiKind` with a database limit, a claim before the
  call, structured facts in, everything the model returns treated as a
  suggestion a person confirms, and a line on the privacy page.
- New web results: keep only what the search returned and the cited text
  supports; show sources; never rank by anything but the reasons shown.
- New outbound email: a draft the board sends itself, unless #36 covers it.

---

## 36. Walkup sends no email to anyone unless a board administrator has approved it

**Decided by the lead engineer on Doug's behalf, 2026-10-14**, after Doug asked
for reminders and statements by email ("every reminder is a manual step").
This relaxes #22's "No automatic sending" (and the matching sentences in the
Terms and the Privacy Policy). It does not relax #22's "No payment
initiation". Built from `docs/specs/money-and-reminders-spec.md`;
migration 0055.

What "approved" means:

- **A batch.** The board reviews drafted emails (who, why, the numbers, the
  optional note) and a board administrator presses "Send these N emails from
  Walkup". Approval is recorded (`email_batches.approved_by/at`).
- **A standing rule.** A board administrator switches on a rule per reminder
  type ("send a dues reminder when a unit is N days overdue"). Each rule is
  visible, pausable, and has a send log. The administrator who switched it on
  is the approver of everything it sends. Rules exist only for dues reminders;
  statements, late-fee notices and announcements are always a batch.

What is enforced in SQL, not in the app (0055): recipients are people in this
association whose address still matches; **one email per person per week per
kind; at most 20 a day for a week after sending is switched on, then the
board's daily limit (default 60, never above 200); 300 an hour for the whole
platform**; never to an address that hard-bounced or complained; never to
someone who opted out (**opt-out** is per kind or for everything, honoured at
send time); a reminder is skipped, not sent, if the balance in it is no longer
what the ledger shows; a message sends once (claim token plus the provider's
idempotency key); sending is off until a board administrator turns it on and a
reply-to contact is set; a platform administrator can suspend an association.

What an email may contain: text built from a template and facts read from the
ledger (money formatted from stored text values), plus an optional note the
board typed (500 characters, no links or addresses). **No model writes any
email.** No account number, routing number or Zelle handle is ever in an email;
the email links to the owner's page in Walkup (or, for an owner with no login,
says to ask the board). Every email carries who it is from ("Walkup on behalf
of {association}", from `notifications@walkuphoa.com`), the board's contact as
reply-to, a one-click unsubscribe link and header (RFC 8058, https only), and a
plain footer naming DS Collective LLC and the association (`LEGAL_ADDRESS`).

**Delivery and the no-key fallback.** Delivery is through Resend's HTTP API.
`RESEND_API_KEY` is optional: without it (or with `EMAIL_SENDING_DISABLED=1`,
or while `LEGAL_ADDRESS` is still the placeholder) the app works fully with
**drafts fallback**: drafts are prepared and reviewed, opened with `mailto:`,
and "Mark as sent" records them. Nothing is sent and no approval is consumed.

**Service role.** #28's single exception (the daily bank sync) becomes three
narrow entry points in `src/app/api/**` (a fourth, the Plaid webhook, is #37):
the bank-sync cron (unchanged), the reminder cron
(`/api/cron/email-reminders`, daily, `CRON_SECRET`) and the Resend webhook
(`/api/email/webhook`, Svix signature, secret `RESEND_WEBHOOK_SECRET`). The two
new ones use the service key only through `serviceRpc()`, an allowlist wrapper
that can call six named functions (`email_run_rules`, `email_claim`,
`email_mark_sent`, `email_mark_failed`, `email_record_event`, `email_purge`)
that the service role may call. `email_claim`, `email_mark_sent` and
`email_mark_failed` are also executable by signed-in users, because the board's own
"Send these emails" action calls them with the board member's session; each one
re-checks that the caller is a board administrator of that association (or owns the
claim) inside its body, and the second attack round confirmed nothing leaks. The
other three are the service role's alone. They never read or write a
table directly; a unit test fails if any other file imports the wrapper or
reads the service key.

**Signed-out writes.** #34's single `anon` function becomes three. The two
added are `email_preference_for_token()` (reads) and `email_unsubscribe()` (sets
an opt-out flag). The token is 48 bytes of randomness stored on the person's
preference row; a wrong token returns nothing. The lint test lists all three.

Two points beyond the spec, found while building:

- **Redaction is the one exception to "an approved message cannot be
  changed".** The outbox guard freezes `to_email` and `facts` after approval,
  but "Remove personal data" must blank them. The guard honours a
  transaction-local setting (`walkup.email_redaction`) that only
  `email_redact_person` sets; no update policy exists for anyone else.
- **The cron claims only plain kinds** (`dues_reminder`, `late_fee_notice`). It
  has no session to read a statement PDF or an announcement body, so a
  statement or announcement batch whose sender died waits for "Resume sending"
  on the review page.

History is kept 24 months, then removed by the daily job; "Remove personal
data" blanks addresses sooner. Bounces and complaints put the address on a
per-association block list a board administrator can clear.

---

## 37. A second narrow service-role path: the Plaid webhook receiver

**Proposed 2026-10-14 (PL3); needs Doug's approval before merge.**

#28 allowed exactly one service-role path (the daily bank sync cron). Plaid's
webhooks have no signed-in user, so a second is needed to learn, without
waiting for the next cron, that a bank needs attention (login required,
pending disconnect, permission revoked). It is kept as small as #28's:

- `src/app/api/plaid/webhook/route.ts` creates a service-role client inside the
  route, in the same way the cron does, and uses it only to call
  `flag_bank_item_for_attention(p_item_id)` (0058). The client is not exported
  or shared.
- The route trusts nothing until Plaid's `Plaid-Verification` signature
  (ES256, key fetched from Plaid by `kid`, issued within 5 minutes, body hash
  equal to the raw body) verifies. Anything else is a 401. Only four item
  events are acted on; every other verified webhook is a 200 no-op, and
  `SYNC_UPDATES_AVAILABLE` is ignored on purpose (the cron remains the only
  unattended sync).
- The function is SECURITY DEFINER with a pinned search_path, executable by
  `service_role` only, and does exactly one thing: `active` to `error` on the
  matching connection. It reads and writes no token and no ledger row, cannot
  touch a disconnected connection, and is idempotent.
- `PLAID_WEBHOOK_URL` is set in Production only. `/api/plaid/webhook` (exact
  path) is in `PUBLIC_PATHS`.

What it does not change: #18's rule everywhere else, #24's token handling,
#29's rule that only a board member's action posts to the ledger.

---

## 38. The owner portal: what an owner can read, and the one thing that was missing for them to sign in as themselves

**Decided by the lead engineer on Doug's behalf, 2026-10-14.** Built from
`docs/specs/owner-portal-spec.md`; migration 0054.

Owners get a home page (`/owner`), a unit statement with a running balance, the
payment instructions, their reports, board announcements (to everyone or chosen
units, pinned, optional attachment, no comments), the documents the board
shared, building contacts and emergency facts, and a profile. Everything an
owner reads that is not already under RLS comes through a SECURITY DEFINER
function that returns nothing to anyone but the unit's owner or a financial
reader. Announcements are written only through RPCs; read receipts are counts
for the board only (no names). Invites can now point at an existing person
(`invites.person_id`) so the owner who signs in IS the owner whose unit and
history the board entered; before this an invited owner got a second, empty
person ("claim your record"). Owners may edit their phone and mailing address
but not their name or email. Board-only pages show owners a `BoardOnly` page
that says so and links to the owner page that serves the same need; they never
show an empty state. The statement rule is one rule: net = open charge balances
minus unapplied payments, waivers and write-offs as adjustment lines.

Three things beyond the spec, found while building:

- **The pin cap is enforced on insert too.** The spec's lifecycle trigger
  returned early on INSERT, so a fourth announcement posted already pinned
  skipped the three-pinned cap.
- **`shareDocumentWithOwners` never widens a file pinned to one unit.** It
  clears `restricted_to_unit_id`, so it refuses such a file (and the composer
  says to post to that unit only or pick another file).
- **A viewer that cannot be resolved sees "We couldn't load this page"** (a
  person with no record yet, a session that is not two-step, a failed lookup),
  not "You don't have access", which would be false.

---

## 39. Imports: explicit category mapping, opening balances through an income account, undo by reversal

**Decided by the lead engineer on Doug's behalf, 2026-10-14.** Built from
`docs/specs/import-spec.md`; migration 0056.

Units and owners, past transactions, opening balances and contractors can be
imported from CSV or XLSX by a board administrator. Only the columns the board
maps are kept; the rest of the file never reaches the database. **Every
category must be mapped to an account by a person**, a fund named in a file
must be matched to a fund, and a new category must be declared exempt or not
exempt with **no default exempt flag**. Rows are staged, validated and
committed by SECURITY DEFINER functions: expenses go through `record_expense`,
other transactions through `post_journal_entry` with source `import`, and
**opening balances for units go through `record_assessment_charge` crediting an
income account the board chooses**, so the 1120-H, which traces a payment to
the income account its charge credited, still counts the cash when the owner
pays; ownership goes through `record_ownership_amendment`. A file imports once;
rows are hash-matched so overlapping files add only what is new; one opening
balance at a time. **Undo is by reversal** (#9): the entries are reversed, not
deleted, only while their fiscal years are open, and it refuses if anything now
depends on them. Since 0059 (#40) an undone import also stops counting toward
the 60% and 90% tests and the Form 1120-H figures. The uploaded file is not kept
in the Document Hub and is removed once its rows are staged (since #60 there is
no option to keep a copy). Optional AI mapping sees column names and character
masks of sample values (letters as x, digits as 9), never the values, and runs
as the existing `document_classify` kind.

Walkup creates no logins and sends no invites from an import: people are
created without logins, and the owner portal's "Invite to sign in" (#38) is the
way in.

---

## 40. Two corrections to the books' integrity: reversed entries leave the tax views, and grants and ownership stay inside one association

**Decided by the lead engineer, 2026-10-14.**

**Tax views (0059).** `cash_basis_receipts` and `cash_basis_disbursements` (0006,
redefined in 0022) counted an entry and never looked at whether it had been
reversed. A reversal (same date, debits and credits swapped) matched neither
branch, so the original kept counting: a 100.00 exempt deposit that was
reversed still showed `exempt_income 100.00` in `form_1120h_figures`. Found by
the import work (Undo), and equally true of the bank feed's unpost. Both views
now skip an entry that has a posted reversal and skip reversal entries
themselves, with the same columns, so everything built on them
(`form_1120h_figures`, the tax summaries, provenance, 1099 totals) corrects
itself. **Consequence: a reversed entry no longer counts toward the 60% and 90%
tests or the Form 1120-H figures.** The ledger already netted correctly; only
the tax views were wrong. Tested in `tests/db/tax-views-reversals.test.ts`.

**Integrity guards (0057).** A security review (`docs/security/ATTACK-REPORT-1.md`,
findings 4 and 5) found two rows that RLS alone did not tie together: a
`role_grants` row could point at a person of another association, and a
`unit_owners` row could pair a unit with a person or `association_id` from
another. Each table now has a same-association guard trigger (SECURITY DEFINER,
pinned search path, errcode 42501), in the same shape as the other
same-association guards. Inserts and updates only; existing rows are not
rewritten, and a notice names any that already break the rule.

---

## 41. A fifth narrow service-role path: the Stripe billing webhook

**Approved by Doug, 2026-10-16.** Built in migration 0062 and
`src/app/api/stripe/webhook/route.ts`, switched off until `BILLING_ENABLED`.

Walkup's own subscription is paid on Stripe's hosted pages, and Stripe tells
Walkup what happened (a plan started, a payment failed, a plan was cancelled)
by webhook. A webhook has no signed-in user, so, like the bank sync (#28), the
reminder cron and the Resend webhook (#36) and the Plaid webhook (#37), it
needs the service role. It is kept as small as those:

- The route trusts nothing until Stripe's `Stripe-Signature` (HMAC-SHA256 over
  the exact raw body with `STRIPE_WEBHOOK_SECRET`, timestamp within 5 minutes,
  constant-time compare) verifies. Anything else is a 400 with no database
  call. Only six event types are acted on; every other verified event is a
  200 no-op.
- It reaches the database only through `billingServiceRpc()`
  (`src/lib/billing/service-rpc.ts`), an allowlist of five functions:
  `billing_claim_event`, `billing_finish_event`, `billing_link_checkout`,
  `billing_apply_subscription`, `billing_record_payment`. A unit test fails on
  any other import of the service key in billing code.
- Each function is SECURITY DEFINER with a pinned search path. They write only
  `billing_accounts` and `billing_webhook_events`: Stripe's customer and
  subscription references, status, plan, period end and payment-failed time.
  No card data, no amounts, no names or emails.
- Each event id is claimed once (idempotent), and the subscription is fetched
  fresh from Stripe rather than trusted from the payload, so a replayed or
  out-of-order event changes nothing.
- `/api/stripe/webhook` (exact path) is in `PUBLIC_PATHS`.

What it does not change: Walkup's fee is Walkup's own revenue and never
touches an association's books, bank feed, dues or money (#22, #24); a test
fails if billing code imports any of them. #29's rule that only a board
member's action posts to the ledger stands.

---

## 42. Subscriptions: how Walkup charges, and who gets it free

**Approved by Doug, 2026-10-16.** Supersedes #10. Built in 0062
and `src/lib/billing/`; tested end to end in Stripe's sandbox on 2026-10-16.

- **What is billed.** One subscription per association, paid by a board
  admin on Stripe's hosted pages. Owners never pay Walkup. Tiers by unit count
  from `PLANS` in `site-config.ts` (2 to 6, 7 to 12, 13 to 20 units), monthly
  or yearly; above 20 units is "email sales". The tier follows the unit count
  and changes at renewal, never mid-term. Every plan has every feature.
- **Trial.** 14 days for a new association (changed from 30 on 2026-10-16, 0064; a trial already running keeps its date), no card. Choosing a plan during the trial keeps the free days: Stripe takes the first payment when the trial ends. Tracked by Walkup, so a
  building that never picks a plan never becomes a Stripe customer.
- **Free access.** A platform admin can comp any association from
  `/admin/billing`, with a required reason and an optional end date; the
  history is kept. Every association that existed at launch is comped "Early
  access" with no end date, and stays free until Doug gives notice.
- **When payment lapses.** Stripe retries and emails. Walkup shows the board a
  notice, then allows a 14-day grace period after a failed payment or after a
  trial or plan ends. After that the building may become read-only, but only
  once `BILLING_ENFORCE` is on (it is off). Read-only never blocks viewing or
  downloading records, never affects owners, and never blocks the safety and
  privacy actions or adding a board member.
- **Cancelling.** At the end of the paid period, through Stripe's billing page.
- **Switches.** `BILLING_ENABLED` turns the billing pages and buttons on;
  public pricing words switch from "free during early access" to the trial
  only when billing is on and the Stripe key is live (`lib/billing/launch.ts`).
- **Separate money.** Walkup's fee never touches the association's books,
  bank feed or dues (#22, #24, #41).

Still open, for Doug: final prices and the founding offer, sales tax (CPA,
Chicago lease tax), refunds, and the date early-access buildings start paying.

## 43. Access control: roles, positions and outside helpers

**Approved by Doug, 2026-10-16** ("use your recommendations"). The full
plan, tables and build order are in `docs/specs/access-control-plan.md`.
Builds on #6, #26, #30 and #33.

- **Phase 1, built in 0065.** An accountant who joins by invite link gets 90
  days, like one ticked on Building Info; existing accountants with no end date
  were given one. A building can never be left without a board admin who can
  sign in (a trigger; system clean-up is exempt). A board admin can extend an
  accountant by 90 days in one click.
- **Roles stay four, plus three outside roles to build:** property manager,
  attorney, observer. All outside roles must have an end date. Defaults:
  accountant 90 days, attorney 90 days, property manager 1 year, observer 30
  days. All renewable.
- **Property manager:** a board member without the admin steps (no roles, bank
  connection, posting, email approval, Walkup billing, deleting).
- **Attorney:** governing documents, minutes, legal notices, contracts,
  correspondence, and statements and contact details only for units the board
  shares with them. Read only.
- **Positions** (President, Vice President, Treasurer, Secretary, Director) are
  titles with start and optional term end dates. They grant nothing. A term
  ending reminds the board admins and removes nothing.
- **Only board admins add outside helpers or give roles.**
- **Owners' finances page:** to build, off by default, switched on by the board.
- **One login for several associations:** later, when a manager asks (#11).

## 44. Terms of Service, section 7: the business choices behind the wording

**Decided 2026-10-17** (Doug: "make decisions for the terms"; the choices below
are proposals he accepted by asking for them to be made). They replace every
`LAWYER:` note in `src/app/terms/page.tsx`. The Terms are still not reviewed by
a lawyer, and the page says so.

- **Customer.** The association. The board administrator who chooses a plan
  confirms they are authorized to act for it.
- **Never holds or moves the association's money.** Section 3 now says exactly
  that, and that Walkup receives only its own fee, through Stripe.
- **Tier changes.** At least 30 days' email to the board administrators before
  a renewal moves to a different tier. *To build:* tier changes at renewal and
  this notice are not implemented (see docs/HOW-WALKUP-WORKS.md A2).
- **Automatic renewal.** Stated plainly, shown on Stripe's checkout page,
  cancellable online in one step, and a yearly plan gets an email about 30 days
  before it renews. *To set in Stripe:* Settings, Billing, Subscriptions and
  emails, upcoming-renewal reminders for annual plans at 30 days.
- **Refunds.** A full refund of a yearly charge (first payment or renewal) on
  request within 14 days. Monthly payments are not refundable. No partial
  refunds for unused time, unless the law requires. Refunds are made by hand in
  Stripe.
- **Read-only.** After the 14-day grace period, at least 7 days' email and
  in-app notice before it starts. Enforcement is still off.
- **Price changes.** 30 days, by email to the board administrators and a notice
  in Walkup.
- **Sales tax.** Unchanged and general. Still pending with the CPA.
- **Complimentary access.** At least 90 days' email notice before early-access
  free use ends.
- **Founding offer.** The first 25 associations, counting those already in
  early access, get their first 12 months free (`FOUNDING` in site-config), then
  the plan for their size with 30 days' email before the first charge. There is
  no counter yet; Doug grants it by hand as a comp with the reason "Founding
  offer".
- **Survival.** Amounts owed under section 7 survive an account ending.

Every promise of notice above is a promise Doug keeps by hand until the
notices are built. Do not turn on `BILLING_ENFORCE` before they are.

## 45. Additional Agreed Assessments, and property managers with a main contact

**Built 2026-10-19 at Doug's request** (migration 0066 and `src/app/dues/`).

- **Additional Agreed Assessments.** An extra yearly amount a unit agrees to put
  toward the reserve, on top of regular dues. Per unit, per calendar year, on
  its own bar (a different color from the dues bar), never part of the dues bar.
  - *Voluntary* (the default): nothing is owed, no due date, no late fee, it
    never changes a unit's standing. The agreed amount is an `assessment_schedules`
    row with `is_special = true`. Money given is recorded by a board member as
    an income line on account 4010 in the reserve fund, tagged to the unit,
    source `manual`.
  - *Required* (a board admin only): charged to the unit now as a
    `special_assessment` charge (income 4010), due on a date the admin picks in
    the current year. It is owed, shows in the standing and statement, and
    payments apply to it oldest first like any charge. Once charged it is a ledger
    fact and is not switched back to voluntary in the app. Not allowed if the unit
    already gave voluntarily that year.
  - *Roll-over:* whatever a unit pays toward regular dues beyond its yearly plan
    counts toward its Additional Agreed Assessment. For a voluntary one this is a
    display only (the books keep it as dues income); for a required one the
    unapplied credit already reduces what is owed. Money applied to a required
    charge is counted there, not in the dues bar.
  - Tax treatment of a voluntary contribution (exempt function income or not) is
    a CPA question, as for all income (open question A).
- **Property manager per unit.** A person record (no login) linked to one unit,
  with an optional company. The board adds, edits and removes it.
- **Main contact.** Per unit, owner (the default) or property manager. Walkup's
  own email for that unit (reminders, statements, late-fee notices, announcements
  and the standing reminder rules) goes to the main contact, and so do the dues
  drafts that open in the board's own mail app. It only changes when a board
  member chooses the manager, and only if the manager has an email; with no
  email it falls back to the owner. The manager is a normal recipient: own
  unsubscribe link, bounce and complaint blocking, weekly and daily limits. If the
  manager unsubscribes, the owner is not emailed instead.
- A manager's contact details are visible to the board, the accountant and that
  unit's owner only.


---

## 46. MFA recovery codes, the idle timeout, and a fresh sign-in before access changes

*Approved by Doug, 2026-10-20 (access audit, round 2). Extends #26. Migration
0078.*

**The gap.** #26 made a verified authenticator mandatory, with no way back in
for someone who loses the phone. Support had to move the factor by hand.

**Recovery codes.**
- Ten single-use codes of 10 characters (alphabet without 0, 1, O, I; 50 bits),
  shown as `XXXXX-XXXXX`. Made when a person finishes enrolling an authenticator,
  and again on request under Account, Sign-in and security. Making a new set
  cancels the old one. The set is shown once, with copy, download and a
  "store these somewhere safe" note.
- Only a salted scrypt hash is stored (`node:crypto`, N=16384, 16-byte salt).
  The database cannot run scrypt, so the app hashes and the database compares:
  a signed-in person can read their salts and used flags, never the hashes
  (column-level grants plus RLS; `mfa_recovery_salts()`). The app hashes the
  typed code against each unused salt and submits the digests to
  `mfa_recovery_redeem`, which matches, spends the code and answers. Plaintext
  is never stored, logged or echoed.
- Creating a set needs a two-step code entered in the last 15 minutes (the
  `amr` claim, read in SQL by `mfa_totp_age_seconds()`) and AAL2, so a borrowed
  signed-in browser cannot mint codes. Regenerating asks for a fresh code first.
- **Redeeming** (the sign-in code page, "Lost your authenticator?"): a good code
  is spent and the function deletes that login's rows in `auth.mfa_factors`,
  exactly what unenrolling does. The person is then sent to enrol a new
  authenticator (and receives a new set of codes), and their other sessions are
  signed out. Wrong codes are counted in the database
  (`mfa_recovery_lockouts`): five wrong, then a 15 minute lock that also refuses
  a right code. Unlocking is by waiting; there is no override.

**Why no service-role path.** Supabase's own unenroll needs an AAL2 session, which
is exactly what a person without their phone lacks, and the admin API would need
the service key. The allowed service-key pattern (#28, #36, #37, #41) is for
unattended callers with no user; here there is a signed-in caller who can be
authorized in SQL. So the narrow path is one `SECURITY DEFINER` function
(`search_path` empty, execute granted to `authenticated` only) that deletes
only `auth.uid()`'s own factor rows after a valid code. No new key, route or
allowlist. **To verify on Supabase before relying on it (#21):** that the
function owner may delete from `auth.mfa_factors` there. PGlite has no Auth
schema, so the DB test uses a stand-in table.

**Accepted trade-off.** A recovery code stands in for the second factor, so a
stolen password plus a stolen code opens the account. Mitigations: 50-bit codes,
slow hashes, the lock, single use, and the sign-out of other sessions on use.

**Idle timeout.** After 12 hours with no request the next request signs the
person out (`supabase.auth.signOut()`, which revokes the session server-side)
and sends them to `/login?notice=idle`. The proxy keeps `walkup.activity`, an
httpOnly cookie holding the last request time, rewritten at most once a minute.
No database call. A session with no cookie is stamped, not expired. The cookie
is not signed: editing it can only help the person who already holds the
session, and the real sign-out is the server-side revoke. Requests the browser
makes on its own (prefetch) count as activity.

**Fresh sign-in before access changes.** Saving a change to a person's roles
(`syncPersonRoles`, only when a role is actually added or removed),
`createInvite` and `extendAccountantAccess` need a two-step code entered in the
last 15 minutes (the verified token's `amr` claim; `freshSignInError`). If not,
the action returns an error pointing to `/confirm-sign-in`, a small page that
asks for the current authenticator code and sends the person back. A password
re-entry was not used: the code is already supported, can be verified without
adding a password path, and is the stronger proof. Not applied elsewhere in this
change (revoking an invite, redaction) and not enforced in the database.

## 47. Access hardening, officer positions and outside roles (2026-10-20)

Decided with Doug after the access audit (docs/specs/access-audit-2026-10-20.md). Migrations 0074 to 0080.

- **Accountant reach.** The accountant reads financials, estimates, accounting and tax records only: the documents in
  the financial statement, tax form, invoice, receipt, bank statement, insurance and vendor document categories, plus
  whatever every member reads. Not the board's legal notices, contracts, correspondence or unfiled documents.
  *Deferred:* the accountant can still read every owner's contact details through the database (board and accountant
  share one database role, so hiding them needs the contact columns moved to a board-only table). Decide separately.
- **Owner-visible documents.** Only governing documents, minutes and financial statements can be made visible to all
  owners, checked in the database on direct edits. The definer functions that file shared-area ticket photos are not
  touched.
- **Upkeep money and the EIN.** Estimates, costs and contractors on upkeep are read through board/accountant tables;
  everyone else reads member views without them. The EIN lives in `association_tax_ids` (board and accountant read,
  admin writes), not on the association row owners can read.
- **Invites.** A board member's invite for an existing person is refused when that person holds any role other than
  owner. Board admin, board member and accountant (and outside-role) invites need the invitee's email, only redeem for
  that email, and expire in 3 days (owners: 7). Only a board admin revokes an invite. Extending an accountant also
  brings back access the daily clean-up just ended; the dashboard warns 14 days before it ends.
- **Ending access.** A former owner's role ends the moment ownership is closed (trigger), not at the next daily run.
  A login cannot be removed from the last board admin who can sign in. A signed-in person with no active role sees one
  "Your access has ended" page. Board and admin roles do not expire with an officer term.
- **Positions.** President, Vice President, Secretary, Treasurer, Director with a term (default 2 years, editable);
  one person may hold two offices; Vice President and Director are titles only. Board admin stays a separate switch.
  The Treasurer also carries the books duty (categorize, post and un-post bank transactions, categorization rules, fund
  mapping, budget categories) but not connecting the bank, roles, billing or email approval. The Secretary also
  approves announcement emails. A board admin has every duty. A Change of board moves an office in one step; the
  dashboard warns 30 days before a term ends. Owners see officer titles on Your building.
- **People & Access** (`/access`, board): officers, everyone with access beyond owners (with expiry and extend), invites,
  a "see what a role sees" preview, the access review, and an activity feed built from the audit log.
- **Not built as emails.** The plan listed an email to a person whose access changed. Walkup sends email only after a
  board admin approves it (#36), so this stays a draft the board sends; no automatic email.
- **Still deferred:** one login across several buildings; open signup stays (revisit before launch).

## 48. The three outside roles: property manager, attorney, observer (2026-10-20)

**Built at the product owner's request** (migrations 0077 and 0080; `src/lib/access/outside-roles.ts`). They finish what #43
promised, with deliberately small scopes. All three: invited by a board admin only; the invite needs the invitee's email,
lasts 3 days and only redeems for that email (0075); the grant always has an end date (a check constraint), is 90 days from an
invite or a role checkbox, and is renewed by the same "Extend 90 days" as the accountant's; the daily clean-up and the
Dashboard's "access ends soon" item already cover any role with an end date; two-step sign-in applies as to everyone. None can
approve email, change roles, connect banks, or read the ledger, bank feed, statements, taxes or budget actuals.

- **Observer.** A member (announcements, budget plan, published insurance summary, documents shared with all owners,
  emergency info) plus the Finances summary page, whether or not the board switched it on for owners
  (`owner_finances_enabled` answers true for an observer). Read only: no reports, no notes, no insurance certificate request.
- **Property manager** (a management company for the whole building). A member plus, on **repairs only**, a board member's
  powers: problems, notes (internal ones too), photos, upkeep, quotes, visits, through `can_manage_repairs()` (board or
  property manager) in the repairs policies and RPCs. Reads the contractor list, reviews and notes but does not add or edit
  one (the last four digits of a TIN are blanked on their view). Reads units and people **with contact details**, and the
  documents in the maintenance, permit, vendor, contract, insurance and unit record categories. Each unit's dues standing
  comes through one read-only summary function (`manager_unit_standing`); no charge, payment or ledger row is readable.
  Not theirs, by design: ticket payments (`set_ticket_payments`, linking an expense when closing a problem), bills,
  announcements, email, the other board tools.
- **Attorney.** A member plus the documents in the legal notice, contract and correspondence categories that a board admin
  shared with them in `attorney_shares`: a unit (documents pinned to that unit) or the whole building (documents pinned to no
  unit). For the units shared, owner contact details and the collections standing, through two narrow functions
  (`attorney_shared_owners`, `attorney_shared_units`) and the Collections page. A building-wide share opens documents only,
  not owner details. The board shares from Building & Owners.
- **Where they land.** Property manager: Repairs. Attorney: Documents. Observer: Home. Every page that is not theirs answers
  "Restricted" or "This part is for the board"; a person with no live grant sees one "Your access has ended" page.
- **To confirm.** A property manager's notes and photos show to owners as "The board". The manager cannot pick themselves as
  a problem's assignee (assignees are board members).

## 49. Accountant uploads, board unit documents, and contractors without their tax identity (2026-10-21)

Three changes the product owner approved after the access audit. Migration 0081 (not yet applied anywhere; the rest is
code and tests). It builds on #47 (accountant reach) and #48 (property manager).

- **The accountant adds documents, in five categories only.** Tax form, financial statement, bank statement, invoice,
  receipt: exactly the categories the accountant already reads (`accountant_document_category`, 0074). Never pinned to a
  unit, always **board only** (a financial statement is not shared with all owners even though that category defaults
  to it), always filed as the accountant's own choice (`tag_source = 'manual'`). There is no "Decide later" for them.
  Mechanism: three narrow storage policies for their own uploads under the association path, and one definer function,
  `register_accountant_document`, with the same checksum, duplicate, size, type and stored-object checks as
  `register_unit_document`, a 20 a day limit, and a "30 unregistered uploads a day" rate limit on the storage side. **No
  policy on `documents` changed**: the accountant still cannot insert, update or delete a row directly, so they cannot
  rename, refile, change visibility, bin or touch anyone else's document.
- **They remove their own for 30 days.** `remove_accountant_upload` is a soft delete (the board still sees it in the
  bin and can restore it), only for a document they uploaded, only while their grant is live, only in the five
  categories, only unpinned, only within 30 days. After that the board removes it.
- **The AI reader does not run on their uploads.** The reader is a board job end to end (`claim_ai_call` is board only,
  and the extraction writes need the board's update policy), and making it run for an accountant would mean a new
  write path. So the row is stored `skipped` ("Added by the accountant. A board member can have it read.") and a board
  member presses "Read it again", the existing action. *To confirm:* if the owner wants it automatic, that is a small
  definer function that lets the accountant write only the extraction columns of their own recent upload.
- **Board members and admins add a document for any unit** from Building & Owners: an "Add a unit document" control above
  the unit list (unit picker and kind picker) and a "Documents for this unit" section on each expanded unit card (kind
  picker, upload, the unit's documents with Remove). No database change: 0079 already accepts any unit for the board.
  Same kinds, same board-only, unit-pinned filing, never read by the AI, no notice to the board for its own uploads. The
  general building documents upload on the Documents page is unchanged.
- **A property manager no longer reads the `vendors` table.** It holds each contractor's tax identity (`entity_type`,
  `tin_last4`, `w9_on_file`, `w9_received_on`, `is_1099_exempt`). `vendors_select` is now `can_read_financials` only (board
  and accountant). A manager reads contractors through `vendors_manager`, a definer, security-barrier view with every
  column except those five (the column list is explicit, so a column added to `vendors` later stays hidden from a manager
  until someone adds it). `address` stays: it is where the contractor works from, not a taxpayer record; say if the owner
  disagrees. Board and accountant also read the view, with the same rows. `request_ticket_quotes` and `set_ticket_plan`,
  the two invoker functions that look a contractor up for a manager, now read the view (patched from the catalog, like
  0080), so a manager's quote requests still refuse an archived or do-not-use contractor.
- **App.** `src/lib/contractors/vendor-source.ts` is the one place that decides table or view (`vendorSource`), drops the
  tax columns from a select list (`vendorColumns`) and answers "unknown, not missing" for a tax flag (`taxFlag`), so a
  manager never sees a false "No W-9 on file". Embedded `vendors(name)` selects on tickets and upkeep became a second
  query by id (`vendorNames`), because an embed reads the table under the caller's policy. A manager's Problems list
  shows no "W-9 collected" column; the contractor page hides the W-9 and business type lines. A unit test lists every file
  that reads the table and fails when a new one appears.
- **Accepted.** (1) The accountant's uploads sit unread by the AI until a board member asks. (2) A removed upload's file
  stays in storage with its row, like every other soft delete.

## 50. Phone and mailing address move to a table the accountant cannot read (2026-10-21)

Closes the item #47 deferred: "the accountant can still read every owner's contact details through the database."
Approved scope; migration 0082.

- **What moved.** Only `phone` and `mailing_address`, from `public.persons` to `public.person_contact_details`
  (`person_id` primary key, cascade on delete; `association_id` filled from the person by a trigger, never trusted from
  the caller; `updated_at`). Existing values were copied across and the two columns dropped (the drop has no CASCADE, so
  it would fail loudly if a view or index depended on them; none did). **`email` stays on `persons`**: sign-in, invites,
  email sending and about thirty pages read it, and the owner decided not to move it. So the accountant still reads
  names and email (the books and the tax accountant record need them), and no longer reads a phone number or a home
  address.
- **Who reads it.** The board (`is_board`: board admin and board member); the person themselves (their own row); a
  property manager (as in #48, units and people with contact details); an attorney **only** through
  `attorney_shared_owners()` for the units shared with them (the function now reads the new table; an owner with no
  details still appears, with blanks). Not the accountant, not other owners, not observers, not another building.
- **Who writes it.** The board (insert, update, delete). The person themselves **only through `update_my_profile()`**,
  which keeps its signature, its checks (phone 40 characters, address 300, a person on file in that building) and now
  removes the row when both fields are blank. There is no direct self-write policy. `update_my_profile` never had a
  rate limit and still has none.
- **Audited.** Same `tg_audit()` trigger as other tables. The audit table's record id is the person's id (a generated
  `id` column equal to `person_id`), so one id finds a person's history. Only a board admin reads the audit log.
- **Functions rewritten from their current definitions.** `redact_person` (clears the row and scrubs its audit rows,
  including the delete the clearing just logged), `delete_former_member` (refuses while the row holds a phone or an
  address; an empty row goes with the person), `import_commit` (a new person's phone and address go to the new table),
  `update_my_profile`, `attorney_shared_owners`. The three long ones are patched in the migration from
  `pg_get_functiondef()` and fail if the expected text is not found.
- **App.** `src/lib/people/contact-details.ts` reads (`loadContactDetails`, `loadAllContactDetails`) and writes
  (`saveContactDetails`) the table. Embedded selects such as `persons(full_name, phone)` became a second query. The
  accountant's pages never request it: HOA Dues asks for a property manager's phone only when the viewer is the board,
  and the statement PDF leaves the owner's address out for an accountant. A person's own data export includes their
  details. The board adds a person in two steps (person, then details); if the second fails the message says the
  person was saved.
- **Accepted.** (1) A person's own row is readable at AAL1, as `persons_select` already was (0025 note). (2) Audit rows
  written before this change keep the old phone and address inside `persons` entries, readable by a board admin only;
  `redact_person` still scrubs them for a removed person. (3) A property manager keeps reading every person's details,
  as #48 decided. (4) The board's two-step create is not atomic.


## 51. The notices the Terms promise are built

**Built 2026-10-22** (migrations 0084 and 0085; `src/lib/billing/notices.ts`, `src/app/api/cron/billing-notices`).
This is the "to build" in #44. Doug chose: the system sends the notices by itself, with no approval step.

- **What is noticed, and how long before.** A price change, 30 days. Read-only, 7 days (on top of the 14-day grace
  period). The end of free early access, 90 days. The end of a founding year (first charge), 30 days. Tier changes
  at renewal are still not built, so they have no notice.
- **How a notice is made.** A platform admin schedules a price change on /admin/billing (at least 30 days ahead); sets
  the end date of an early-access comp (at least 90 days ahead, `billing_end_early_access`); or grants a `founding`
  comp (a new comp kind, end date at least 30 days ahead). The daily run (`/api/cron/billing-notices`, 15:30 UTC)
  turns those dates into notices, and, while `BILLING_ENABLED` is on, opens a read-only notice for any building in
  its grace period or already lapsed.
- **How it reaches people.** The same run emails every active board admin of that building (one email each, three
  tries, from notifications@walkuphoa.com, reply-to support) and the board sees the notice on the Dashboard and the
  Billing tab. These are required notices about the account, so they carry no unsubscribe link and do not go
  through the association's email approval flow: they are Walkup writing to its customer, not the board writing to owners.
- **The guard.** With `BILLING_ENFORCE` on, a building is not made read-only until a read-only (or early-access or
  founding) notice has been emailed at least 7 days earlier. If the notices cannot be read, nobody is made read-only.
- **Ending a comp by hand skips all this.** "End comp" on /admin/billing ends access at once. It warns, and is for
  test buildings; for a real customer, set an end date.
- **Secretary (0085).** A batch the Secretary approves for an announcement is now sent without waiting for an admin.
- **Still by hand:** the yearly refund (a full refund within 14 days is made in Stripe). A request button with a
  retention offer was asked for and is not built yet: the offer itself has to be decided first.

## 52. Doug's answers to the open product decisions

**Decided 2026-10-23.**

- **Auto-renewal** is a feature: plans renew automatically, and a board admin can turn auto-renew off (and back on) from the Billing tab on Your account. Turning it off ends the plan at the end of the paid period (Stripe `cancel_at_period_end`). *To build.*
- **Signup stays open.** Doug wants to hear about every new signup and to have a master view, as the owner of the company, of every building that has signed up and who is involved in it (platform admin only). *To build.*
- **The accountant sees only the Treasurer's and the President's contact details** (email and phone), not other people's. *To build:* a larger change, since the accountant reads people through `persons` today.
- **One login across several buildings:** deferred.
- **Still to answer:** the retention offer before a yearly refund request; where the 1099 filing-method and W-9 controls go (explained, recommendation given); verified due-date templates (explained); the open style questions from the 2026-10-19 design audit (re-asked).

## 53. Answers to the remaining product and style decisions

**Decided 2026-10-23.**

- **Refund retention offer** (shown before a yearly refund request can be submitted): 2 free months, then $15 a month for the following 4 months. Walkup never moves money, so Doug applies the credit by hand in Stripe. *To build, with the request button.*
- **1099 and W-9:** drop the Form 1096 card and the paper-or-electronic chooser (Walkup never files with the IRS). W-9 status stays on each contractor's page and as the Dashboard reminder.
- **Due dates:** write verified-rule sets for the 1120-H, 1120 and 1099-NEC with IRS sources. They stay "Estimated" until Doug or his CPA marks each one verified.
- **Style:** the bank feed categorization bar is green. The unsubscribe page title matches 20px. The Dashboard building graphic's label moves to Outfit. Tax and insurance hand-built cards convert to the navy-header Card. Em dashes stay removed from PDFs and citations. The 44px approve-bar buttons and the "None" option in the tax-template mapping stay.

## 54. What was built from #52 and #53

**Built 2026-10-23, not yet released** (migrations 0086, 0087 and 0088).

- **Master view and signup alerts (0086).** `/admin/buildings` (platform admin only) lists every building newest first: when it signed up, units and owners, plan or trial, and the people with a role beyond owner (name, email, roles, last sign-in). The daily run at `/api/cron/billing-notices` emails the platform admins once per new building (`platform_signup_alerts` records what was announced). It is a daily email, not instant.
- **Auto-renew switch.** Account, Billing: a board admin turns auto-renew off (Stripe `cancel_at_period_end`) or back on. Off ends the plan at the end of the paid period.
- **Refund requests (0087).** A board admin on a yearly plan, inside 14 days of the charge, sees "Request a refund". A pop-up first offers 2 free months, then $15 a month for 4 (taking it is a request of kind `offer`); only "No thanks" reaches the refund request. Either way support is emailed and the request shows on `/admin/billing` to be marked done after Doug acts in Stripe.
- **Tier changes at renewal (0088).** The daily run notices a building whose unit count moves it into another tier, for the first renewal at least 31 days away, and (only with `BILLING_TIER_AUTO=1`) moves the plan at Stripe on that renewal, with no proration. Without the switch the notice goes out and no price changes.
- **Form 1096 and the filing chooser are gone** from the Taxes tab, the Building summary and the features list. The 1096 logic stays in `determine.ts` unused and unreachable.
- **Due-date rules.** A new link-only template `irs_1120_2025` joins the 1120-H and 1099-NEC rules; `docs/tax-rule-verification.md` is the checklist for Doug or the CPA to verify all three. Nothing is verified by code.
- **Accountant contact details.** On the dues and collections pages the accountant sees the Treasurer's and the President's email and "on file" for everyone else (`src/lib/access/contact-mask.ts`). This is the page side only: the database still returns `persons.email` to the accountant's own login, because sign-in, invites and every email Walkup sends read that column.
- **Style (#53).** Green bank-feed bar, 20px unsubscribe title, Outfit on the building graphic and the line chart, navy section headers on the insurance review form, facts form and switching checklist.

## 55. Small leftovers cleared (not yet released)

**Built 2026-10-23** (migrations 0089 and 0090).

- **Announcement files (0089).** A file added from the announcement composer is filed as "Announcement file", a category that can be shared with all owners, because attaching it to a notice for owners is the decision to share it. Before, it was filed as "Other" and always hit the sharing error. The AI classifier never re-files it.
- **Property managers and the assignee list (0090).** `repairs_assignees()` gives the board and a property manager the board's names for the problem page's picker, which was empty for a manager.
- **Unused code removed:** `RenameForm` and `linkExistingDocument`.
- **Words:** the board member role text and the Features page (People and access, property managers, attorneys and observers) match what the roles can do.
- **Idle-timeout cookie.** With `ACTIVITY_COOKIE_SECRET` set it is signed (HMAC), so a timestamp can't be written by hand; empty keeps it as before. A browser prefetch no longer counts as activity.
- **Decided to leave:** the Repairs "Needs a decision" section stays hidden (it was left out on purpose to keep the page short); the bank rule `auto_post` stays unset by the app (DECISIONS #29: nothing reaches the ledger without a click); old phone numbers stay in audit rows (only a board admin reads them, and they are the history of what changed). Contractor document links on the problem page for a property manager are not changed.

## 56. Founding offer changed to free for life (landing page only so far)

**Decided 2026-10-30 by Doug.** The first 25 associations are free for life, not for their first 12 months (replaces the founding offer in #44).

- **Done:** the landing page says so in the hero, the Pricing section and the final call to action.
- **Not done yet, and it must be before launch:** Terms section on the founding offer (`src/app/terms/page.tsx`) and `FOUNDING` in `site-config.ts` still say 12 months; the billing code grants a 12-month comp and the notice emails (`founding_charge`, 30 days before the first charge) assume a first charge happens; the FAQ and pricing wording; the lawyer review of the Terms. Until those change, the page and the Terms disagree, and the Terms are what a customer could rely on.
- **Open for Doug:** whether "free for life" means the life of the association's account or the product, whether it survives a building changing hands, and what happens if the building passes 20 units.

## 57. Owners can pay dues online through Stripe Connect (narrows #22 and the subscriptions plan)

**Decided 2026-11-12 by Doug.** **Status:** built 2026-11-12 (migration 0097, not yet on prod), waiting on Stripe setup, a test-mode run and a lawyer review before launch. Build plan and launch checklist: `docs/specs/dues-online-payments.md`. Doug's answers: owners always pay the full open balance, and a failed payment counts as not paid.

Owners can pay dues by ACH from the HOA Dues tab. This narrows "No payment initiation" in #22 and the "no Stripe Connect, no dues collection" line in `docs/specs/subscriptions-plan.md`. Those rules were written to keep Walkup from holding money or credentials. This design keeps both of those promises.

- **Stripe Connect, Standard accounts.** Each association connects its own Stripe account from the HOA Dues tab. Money goes from the owner to the association's Stripe account and then to the association's bank. Walkup is never the merchant of record, never holds funds, and stores only the connected account id (`acct_...`).
- **ACH only.** No cards. Owners link their bank on Stripe's hosted page. Walkup never sees or stores a bank or routing number.
- **The association pays Stripe's fee** (0.8%, capped at $5 per payment, at the time of writing). Owners pay exactly what they owe. No surcharge, no convenience fee, and Walkup takes no cut (no application fee).
- **Owner-initiated only.** Every payment starts with the owner pressing Pay. No autopay and no standing debit mandates. Autopay would be a new decision.
- **Board admin only** connects or disconnects Stripe, behind the existing MFA gate. Same rule as the bank feed (#24, #26).
- **#29 still holds: nothing reaches the ledger without a click.** A successful payment marks the unit "Paid online, pending deposit". It does not touch the ledger. The dues credit and the Stripe fee are posted when a board member confirms the Stripe payout in the bank feed, the same way a bank deposit is confirmed as dues today.
- **ACH timing is shown honestly.** ACH takes about 4 business days to settle. Until it settles the payment shows as pending, never as paid. A failed or returned payment clears the pending mark and tells the owner and the board.
- **Separate from Walkup's own billing.** The subscription webhook keeps its narrow scope (it "never touches the association's books"). Connect events get their own endpoint, signing secret and allowlist.

## 58. Terms of Service expanded before the lawyer review (extends #44 and #57)

**Decided 2026-11-12 by Doug** ("be a lawyer for a minute; I will check with a real lawyer too"). **Status:** drafted, **not reviewed by a lawyer**. It must be before online dues payments are switched on.

`src/app/terms/page.tsx` now has 18 sections. New or widened:
- **4. Your association's responsibilities:** the board owns compliance with its documents and the Condominium Property Act, what it sends, what each owner owes, late fees and collection steps, tax filings, and who it invites. Walkup is not a debt collector.
- **3.** Walkup is not a bank, money transmitter, payment processor, collection agency, law firm, property manager or fiduciary. What is in Walkup is a working record, not the official books.
- **7. Paying dues online:** the real text shows only when `DUES_PAYMENTS_ENABLED` is true. Off, it says Walkup takes no dues payments today. Covers roles (association is payee and merchant, Stripe processes, Walkup is software), the association's Stripe agreement and fees, the owner's debit authorization, ACH timing and returns, records, refunds and disputes, Stripe holds, and turning it off.
- **11 to 14:** intellectual property, a stronger warranty disclaimer, a wider limit of liability (payments and outside services named), and an indemnity by the association.
- **16 and 17:** a 30-day notice step before a case, Cook County courts as the only venue, a one-year claim period, and general terms (notices and e-signature, assignment, severability, force majeure).

**Decided by Doug 2026-11-12, for the lawyer to confirm** ("make decisions for the lawyer decisions but I will double check"):
1. **No arbitration and no jury waiver.** Customers are volunteer boards, and arbitration costs more than it saves. A class-action waiver is included, to the extent the law allows.
2. **The indemnity binds the association only**, never a board member personally who signs in its name with authority. The one-year claim period stays.
3. **Liability cap:** the greater of 12 months of fees or **$500** (was $100). Payments and outside services are named in section 13.
4. **Stripe wording:** "Stripe's services agreement", the agreement a Standard connected account accepts. Counsel confirms Stripe's current wording and the ACH debit authorization on Stripe's page.

## Bills: built, hidden, saved as a future feature (2026-11-13)

Doug moved Bills from Repairs & Upkeep to Budget & Spending, showed it as "Coming Soon", then hid the tabs entirely. Nothing was deleted. It stays a **future feature to add**.

- **Kept in place:** `src/app/repairs/bills-view.tsx`, `src/app/bills/` (form, table, actions), `bill-filters.tsx`, `bill-metrics.tsx`, `src/lib/upkeep/bills*.ts`, and the `recurring_bills` table. Walkup records and reminds; it never pays a bill.
- **Hidden by:** `BILLS_TAB_ON = false` in `src/components/budget-tabs.tsx` (also hides the Budget pill, since there is nothing to switch between), and `viewsFor` in `src/lib/repairs/problems-params.ts` no longer lists Bills for Repairs & Upkeep. `/budget?tab=bills` still shows "Coming Soon" only.
- **To bring it back:** set `BILLS_TAB_ON = true`, render `BillsView` for `?tab=bills` in `src/app/budget/page.tsx` instead of "Coming Soon", and update the views test in `tests/unit/repairs-problems-params.test.ts`.

## Policy pages updated for the 2026-11-13 app changes (extends #44, #57, #58)

**Done 2026-11-13 by Doug's request ("think like a lawyer").** Still **not reviewed by a lawyer.** Terms, Privacy and Security were brought in line with what the app does now:
- **Terms (3, 4, 5, 6, 8, 13, 14):** financial reports and PDFs are unaudited and not for lenders or courts without a professional check; upkeep schedules and flags are a planning aid, not an inspection, and the board owns building safety; "call 911 first"; contractor paperwork flags, ratings and the "Utility / Not needed" label are reminders, not verification; the emailed financial report; automatic contractor searches and the 25-a-day limit; no personal information in free-text boxes; no bodily-injury or property-damage liability for building condition or contractor work; indemnity extended to contractor choice, building condition and documents the association shared.
- **Privacy:** contractor records (W-9 flag, last four of a tax ID, insurance and licence dates), upkeep and problem records, recent searches kept only in the browser, the "Describe the job" box sends typed words (up to 8, letters only) to Google and Anthropic, automatic searches, the financial report email (Resend, PDF, up to five typed addresses, not in the email log), a "Information your board shares" section and a breach-notice line.
- **Security:** Resend line covers the emailed financial report.

**Open items for the lawyer and for Doug**
1. `DUES_PAYMENTS_ENABLED` is still false, so the Terms say Walkup takes no dues payments, yet the Collections page now has a Set Up Online Payments button and the app lets a board admin connect Stripe. The two must agree before anyone connects: either flip the flag (after counsel reviews section 7) or hide the button.
2. The emailed financial report is sent straight through Resend and is **not** written to `email_outbox`, so the board has no in-app record of it. The policies say so; better to log it.
3. Free-text search words cannot contain digits but could contain a name; a name filter is not built.
4. Consider an entity insurance policy (general liability, E&O, cyber) and a written contractor-vetting disclaimer in the contractor pages themselves.

## 59. Open signup to every state; first quick fixes from the requirements review (2026-12-18)

**Decided by Doug** while reviewing step 1 ("Discover and sign up") of the requirements sheet.

- **Every state can sign up.** The other-states waitlist is closed: the landing form and action are removed, and migration 0111 drops `join_state_waitlist()` (so #34's one signed-out write path is gone; the two unsubscribe functions from #36 remain). The `state_waitlist` table and its rows are kept for a one-time "we are open" email; nobody can reach it through the API. The landing page says Walkup works in any state, with the tax and insurance checks written for Illinois today. The Terms already allowed use elsewhere (section "built for Illinois today"), so they are unchanged.
- **No state note in onboarding, no "IL" default.** The address pick fills the state; nothing is silently kept.
- **Short name** is the street number and name without the street type ("2158 N Damen"), offered and never overwritten.
- **One free trial per account (email).** A later second building (not built yet) goes straight to a plan; it does not get another 14 days. The trial is tied to the person, not the building.
- **Quick fixes:** the invite signup form asks for 12 characters like the server; recovery codes need no tickbox (copy or download continues); the confirm-email and backup-code screens explain themselves in plain words; the "already in another building" message says to use a different email.
- **Still to do from this review:** terms acceptance saved at signup (row 9), any-browser email links (row 12), easier two-step setup, welcome screen, outside-helper expiry and the 15-minute code re-check (rows 22 and 39, after a Plaid check), per-unit pricing above 20 units ($2.50 a unit a month), plan chosen at signup, more than one building per login.

## 60. The Building area: ask less, say what was assumed (2026-12-22)

**Decided by Doug** in the requirements sheet (v9, area 2). Migration 0113.

- **No "owner since" question.** An owner added without a date is saved with the stand-in date 1900-01-01, always shown as "Owner before Walkup" (`src/lib/building/owner-since.ts`). A real date is asked only when a unit changes hands. The date never limits what an owner can see.
- **Owner names** are one optional screen (`/setup/owners`): names only, no email, role, sign-in or invite.
- **"Unit 2", "#2" and "2" are one unit** everywhere a unit is added, renamed or imported.
- **Ownership percentages** stay blank until typed or "Split equally" is pressed. Two changes may share a date: the newer counts, both stay in the history. A partly filled import column is left out and said so.
- **Imports:** the file is never kept; a sixth unfinished import cancels the oldest draft; the preview is worked out again each time it opens; only uncertain column matches are asked about.
- **Contact owners write to** starts as the admin who created the building, visible and editable, and is confirmed when email sending is turned on.
- **Floor stays** on the unit form: the building drawing and the unit order use it.

## 61. Bank and books: confirm the start, sort in one place (2026-12-22)

**Decided by Doug** in the requirements sheet (v9, area 3). Migrations 0114 and 0115.

- **Starting balance.** After the bank connects, the Bank page asks "On January 1 your account held $X. Is that right?" The figure is worked back from today's balance only when nothing is missing; otherwise the board types it from the statement. A board admin confirms it. It posts one entry (cash against fund balance) dated the first day of the books. Changing it reverses the old entry and posts a new one.
- **One opening only.** A confirmed starting balance and the full opening-balances import refuse each other, so money is never counted twice. Transactions dated before a confirmed start refuse to post.
- **Opening balances are not money in.** Home and Budget leave them out of money in and out; the running balance still includes them. Reports say so while the starting balance is not confirmed.
- **Moves between the building's own accounts** are matched in pairs and recorded once. The other half cannot be posted on its own; undoing the transfer frees it. A move between two accounts that share one cash account in the books changes nothing there.
- **Guesses are confirmed one at a time.** They are never included in posting everything at once.
- **Change category** works for any posted transaction in one step, except deposits of owners' online payments, which are already split by unit.
- **Past transactions import:** a blank category waits on the Bank page, transfers are left out and counted, a missing year is made, and the only connected bank and its fund are filled in. New categories ask no tax question; new income stays unconfirmed until Taxes asks.
- **Budget** starts as an editable draft from last year. Nothing is saved until the board accepts it.
- **Bill suggestions and payment matching** are built inside the Bills view, which stays hidden (see "Bills: built, hidden" above).

## 62. HOA Dues: three questions, then Walkup does the filing (2026-12-22)

**Decided by Doug** in the requirements sheet (v9, area 4). Migrations 0116 and 0117. Changes #29 and #57 where noted.

- **Setup** asks three things: what each unit pays, which day, how owners pay. Saving amounts charges nobody.
- **Who already owed.** One balance per unit, owed or credit, dated the day before Walkup's own dues begin. Money owed is the same "Balance carried forward" charge the import makes, so the two can't both be counted. A credit is an unused payment against the fund balance, since its cash is already in the bank's starting balance. A balance that was imported or paid toward can't be changed here, and a date on or after dues Walkup already charged is refused.
- **Missing funds, categories and years are created** when dues need them. A category the board switched off stays off, and the error says so.
- **One form for money from an owner.** It says where the money will be filed before it is saved. What a unit owes comes first; it suggests a reserve gift only when nothing is owed and the amount fits what the unit agreed to give.
- **Automatic charges can be undone after the day they were made,** until something is paid toward them, a late fee follows, they are waived or written off, or the year closes. Walkup does not charge that period again by itself.
- **Exact Stripe payouts are recorded by the daily job** (changes "a person confirms every deposit" in #29 and #57). Only when the bank names Stripe on the deposit, the amounts are equal to the cent, the dates are within 7 days, it is the only possible match, and it equals dues less fees. Anything else waits for one click. One a person took back out is never recorded again.
- **Owners may pay part of the balance online,** at least $1 and never more than is owed. The full balance is now after any credit the unit holds.
- **Notes in emails** may link to walkuphoa.com over https and name the building's own contact address. The database refuses anything else.
- **People fix their own name.** Email stays with the board, because it is how they sign in.
- **Reminders are one switch** over the two rules. It still asks for consent, and still needs sending turned on first.
- **Late fees are off** until a board admin turns them on, and the form says Walkup has not checked the legal limits.
- **Online payments are not mentioned** where Stripe isn't available.

## 63. Sign-up: look first, two-step at the bank (2026-12-22)

**Decided by Doug** in the requirements sheet (v9, area 1); Doug says Plaid confirmed the change on 2026-12-22. Migration 0118. Changes #26 and #46. Plan: `docs/specs/two-step-at-bank.md`.

- **A new account chooses** "Look around" (a made-up, view-only sample building, marked MOCK DATA on every view) or "Set up my building". Neither needs an authenticator.
- **Two-step starts at the bank connection.** The database gate from 0025 is not loosened. Before two-step, narrow functions let an account set the address and units of its own empty building, and nothing else. This is stricter than the sheet: documents and maintenance also ask for two-step first.
- **Someone joining by invite sets up two-step first,** because that building already holds other people's details.
- **Remember this device for 30 days,** off by default. Bank connection, roles, invites and passwords still need a code from the last 15 minutes.
- **The free trial is 30 days, once per account email.** Only a hash of the email is kept. Trials already running keep their date. The 14-day refund and 14-day payment grace are unchanged.
- **Agreeing to the Terms is recorded** with the date and the version.
- **Password typed once,** with an eye to show it. The rule against using your email name is gone; the 12-character minimum stays.

## 64. Documents: drop files in, sort later (2026-12-24)

**Decided by Doug** in the requirements sheet (v9, area 5).

- **Nothing is required** to upload. Walkup suggests a category; the board confirms or changes it. A new file is seen by the board only until someone shares it.
- **Extra files wait their turn** instead of being refused past ten. The 25 MB limit and the check of a file's real contents stay.
- **An accountant no longer has to pick a category first.** The declaration and certificate are not a setup step.

## 65. Taxes: two questions, and no one-click sign-off (2026-12-24)

**Decided by Doug** in the requirements sheet (v9, area 6).

- **Setup** asks the legal name and EIN, then the incorporation date. Both can be skipped, and no annual report date shows without the incorporation date.
- **"Confirm all"** covers only lines copied from the building's own details (name, address, EIN, dates). Every money line is still confirmed one at a time.
- **The paper or electronic 1099 question is gone.** Instructions for both are shown.

## 66. Maintenance: report in a sentence, finish in a tap (2026-12-24)

**Decided by Doug** in the requirements sheet (v9, area 7).

- **Setup** is a ticked list of common upkeep jobs and one emergency contact.
- **A report needs a few words or a photo.** Walkup writes the title. An owner's own unit is the default.
- **Access notes are cleared** when a unit problem moves to shared areas, unless the board says to keep them.
- **Mark fixed** needs no cost or note. A cost is never filled in for the board; the expected figure is offered.
- **A W-9 is asked for** once a contractor is paid 75% of the year's reporting limit, not when they are added.
- **Removed:** the star rating on a contractor's own record (reviews stay) and the "how did the visit go" form. Saved answers are kept.

## 67. Insurance: an insurer and a renewal date are enough (2026-12-24)

**Decided by Doug** in the requirements sheet (v9, area 8). Migration 0119.

- **A policy can be saved with two facts.** Kind, start date and premium say "Not added yet" until they are. Status and reminders run on the renewal date alone.
- **A missing premium is never counted as zero.** The yearly total says how many policies have none, and per-unit, share-of-dues and Budget figures wait until all are known.
- **A policy whose kind is not known** is listed above the coverage table and does not count toward any check.
- **A quote still needs its premium.** That is what a quote is for.
- **Year built, stories, roof and construction** are changed in Insurance only. Building shows them.

## 68. People, access and plans (2026-12-24)

**Decided by Doug** in the requirements sheet (v9, areas 1 and 9); Doug says Plaid confirmed the access changes on 2026-12-22. Migration 0119. Changes #30, #43 and #44 where noted.

- **Helpers who can only look** (attorney, observer) have no end date. A board admin can remove them any time. A property manager can make changes and an accountant can add documents, so both keep 90 days.
- **The 90-day access review is gone** (changes #30). Past reviews stay readable. The daily job still ends access when a sale closes or an end date passes.
- **Invites last 14 days for owners, 7 for everyone else.** "New link" replaces an old one, which stops working.
- **Inviting a new owner saves their name and unit first,** so the link opens their own record. The name is shown to the invited person only when they sign in with the email on that record.
- **Move out** ends an owner's units, board position and access together. Nothing is deleted, and the last board admin who can sign in can't be moved out.
- **A board term needs no end date.**
- **Any size building can subscribe** (changes #44): the Association plan plus $2.50 a month, or $25 a year, for each unit above 20. The total is shown before checkout. Checkout stays closed above 20 units until the Stripe price exists. Units added after a plan is bought are not billed by themselves yet.
- **Changing roles, inviting and moving someone out still need a code from the last 15 minutes.**

## 69. Unused credit comes off "past due" everywhere (2026-12-25)

**Decided by Doug.** Money a unit has paid that is not applied to a charge yet comes off its oldest charges first, wherever the app says what is past due: Dues, Collections, late fee suggestions and the dashboard. The reminder emails, statements and the owner's page already did this.

- **Nothing in the books changes.** This is only what is shown. The board still applies the payment.
- **The oldest unpaid charge keeps its date** in reminders, because it is still open in the books.
- **The aging report** still lists open charges in full, as the ledger has them.

## 70. Read-only mode blocks in the database, switched off for now (2026-12-25)

**Decided by Doug** (approved `docs/specs/multi-building-and-read-only.md`, Part A first). Migration 0120. Builds what #44 promised.

- **One answer.** `building_is_read_only()` decides, with the 14 days of grace and an email at least 7 days before about that same lapse. If anything can't be read, the building stays open.
- **Who is stopped:** the board, an accountant and a property manager. Owners are not affected: they can pay dues, report repairs and use their own pages.
- **What always works:** viewing, downloading, choosing a plan, inviting and removing people, privacy requests, emergency info, the daily bank balance, disconnecting a bank and recording payments Stripe has taken.
- **Automatic work pauses too:** new bank transactions, deposit matching, automatic dues charges and scheduled reminders and statements, because the board can't switch them off meanwhile. Missed charges are added once a plan is chosen.
- **The switch** is `BILLING_ENFORCE`, copied to the database by the daily billing run.
- **Part B (more than one building) also approved:** built next, in its own order. In it, a person may be a board admin in one building and an owner in another.

## 71. A record can only link to records in its own building (2026-12-25)

From the security review of Part B. Migration 0121. It does not depend on Part B and can be released before it.

- **The gap:** money functions checked that the caller was on the board, but not that the unit, charge, account or fund they were given was in the same building. Someone who knew another building's random ids could change what its owners owed.
- **The rule:** one trigger, on every link between two building tables, refuses a row that points into another building. It stops everyone, including scheduled jobs and functions that skip table rules. A test fails if a new link has no such check.
- **Logins:** nobody can attach a login to a person directly, not even a board admin. Accepting an invite and creating a building are the only ways.
- **Checked first:** the live database had 174 kinds of links and none crossed buildings, so nothing was repaired. How balances are worked out did not change.

## 72. The chosen building is enforced in the database (2026-12-25)

Part B steps 1 to 3 of `docs/specs/multi-building-and-read-only.md`, migration 0122. Nothing looks different while everyone has one building.

- **Where the choice lives:** on the server, one row per sign-in session (`session_buildings`). With no choice, the person's oldest building. Never from a web address or a form.
- **One rule, not 88 edits.** The plan said to replace every "first building" lookup. Instead the database shows only the chosen building, on every building table and file, so "the first building" is the chosen one, and a page that forgets to filter still can't see another.
- **Functions that skip table rules** go through `has_role_in`, `current_person_id` or `owned_unit_ids`, which are narrowed too. A test fails if a new table has no rule or a new function checks no role.
- **A form opened for one building can't save to another.** Every save says which building its tab was opened for (`src/lib/tab-building.ts`). `current_building()` compares it and refuses the whole request if another is chosen now: "You switched buildings. Nothing was saved." It is only compared, never used to choose. A save that doesn't say is refused for someone with more than one building. This is one check in the database, not one in each of 74 action files. A bank connection remembers the building it began in the same way.
- **Emails already being sent** can still be recorded as sent or failed after the sender switches. The rest wait until someone resumes them.
- **Left alone on purpose:** someone with no live role anywhere still sees only their own unit records, in either building. `check_entry_balanced` stays callable: it shows amounts only for an unbalanced entry, which can't be saved, and revoking it once stopped every ledger write (0012).
- **Steps 4 to 6** (joining a second building, the switcher, billing) are in #73.

## 73. One login can have more than one building (2026-12-25)

Part B steps 4 to 6, migration 0123, after a second security review found no way across buildings.

- **Joining:** an invite adds the building to the login the person already has, and opens it. They must have finished two-step sign-in. Other devices stay where they were. Someone who lost access is told to ask a board admin.
- **Setting up another:** "Set up another building" under Your account, or in the switcher. The name, address and starting accounts are saved in one step. Two presses make one building.
- **Which opens first:** the last one chosen in that sign-in, otherwise the one joined first.
- **Switching** loads the whole app again, so nothing from the last building stays on screen. The header name is the switcher, only for people with two or more, and money pages say where a save goes.
- **There and back:** each tab also remembers which switch it was opened after, so switching away and back in another tab still blocks an old form (this replaces the plain building check in #72).
- **Plans:** each building has its own. No second free trial for anyone who has set up a building before, including buildings from before trial emails were kept. Someone who only joined by invite still gets one for the first building they set up.
- **Known and left:** if someone switches buildings while canceling an online payment at Stripe, that unit's next online payment can wait up to 40 minutes. No money goes astray.
