# Walkup: complete structure and how it works (as of 2026-12-08)

Rebuilt from the repo at commit `61764ab` (2026-11-12), `docs/DECISIONS.md`
(#1 to #58), the earlier snapshot `docs/HOW-WALKUP-WORKS.md` (2026-10-16), and a
read-only look at the two Supabase projects' migration lists. It replaces the
earlier version of this file, which was lost in a container reset.

How to read it: typecheck, lint and the full Vitest suite were run for this
document (results in section 11). The app itself was **not** run, and nothing
here was tested in a browser.

---

## 1. What Walkup is

- Bookkeeping, dues, tax-prep support, insurance, repairs, documents and owner
  communication for **self-managed condominium associations** (built around
  Illinois; priced for 2 to 20 units).
- The user is a volunteer board officer with no accounting training, working
  evenings. Every screen is written for that person.
- Annual output: a defensible **Form 1120-H** package and a clean handoff to the
  next board.
- It **prepares and organizes**. It never files taxes and never gives tax, legal
  or insurance advice.
- **Money:** Walkup does not hold funds. New since 11-12: owners can pay dues by
  ACH through each association's **own Stripe Connect (Standard) account**
  (DECISIONS #57). Walkup is never the merchant of record and takes no fee.
  The feature is behind `DUES_PAYMENTS_ENABLED` and is not launched.
- **Scope has grown past "Slice 1".** `CLAUDE.md` still says only the ledger and
  1120-H are in scope. The code contains the owner portal, accountant access,
  compliance deadlines, repairs and billing as well. `CLAUDE.md` and `README.md`
  are stale on this.

### Standing rules built into the product

- Bank access is read-only (Plaid).
- Nothing reaches the ledger without a board click (#29), including online dues.
- Email to owners is sent **only after a board admin approves it** (#36).
- Every number shows where it came from. Mistakes are fixed by a visible
  reversing entry, never by deleting.
- Two-step sign-in is required for everyone, enforced in the database.
- Each association is walled off from every other by row-level security.
- Every tax figure is provisional and says so. No CPA has reviewed the logic.

---

## 2. Technology stack

- **App:** Next.js 16 (App Router), React 19, TypeScript, Tailwind 4.
  `node_modules/next/dist/docs/` is the reference (`AGENTS.md`).
- **Database and auth:** Supabase (Postgres, Auth, Storage). Authorization is
  Postgres RLS, not application code.
- **Hosting:** Vercel, region `sfo1`, from `main` of `dscollectiveio/Walkup`.
- **Integrations:** Plaid (bank feed), Stripe (Walkup's own subscriptions, and
  Connect for dues), Resend (approved email), Anthropic API (server-side only),
  Google Places / Maps / Street View, address validation.
- **Libraries:** `@react-pdf/renderer`, `pdf-lib`, `exceljs`, `unpdf`, `zod`,
  `lucide-react`.
- **Tests:** Vitest (unit tests, plus database tests on PGlite that run the real
  migrations) and Playwright (5 browser files). GitHub CI runs only a
  dependency audit and an end-of-life check; the test suites run by hand.

---

## 3. Repository layout

```
CLAUDE.md, AGENTS.md          standing instructions and invariants
HOA_Manager_Spec.md           original spec, preserved as written
docs/DECISIONS.md             58 settled decisions; wins over the spec
docs/specs/                   feature specs, incl. dues-online-payments.md
docs/security/                attack reports and reviews
supabase/migrations/          0001 to 0098 in the repo
src/proxy.ts                  CSP nonce, session refresh, 12-hour idle timeout
src/app/                      routes: pages, server actions, API routes
src/components/               shared UI
src/lib/                      logic by domain
tests/unit, tests/db, tests/e2e
vercel.json                   region and three cron jobs
```

`src/lib` areas: `money`, `tax`, `plaid`/`bank`, `statements`, `dues`,
`collections`, `email-outbox`, `import`, `insurance`, `repairs`/`upkeep`/
`contractors`, `documents`, `owner`, `access`, `people`, `billing`, `ai`,
`security`, `supabase`, `site-config.ts`.

---

## 4. Data rules enforced in the database

- Money is `NUMERIC(14,2)`; ownership percentages `NUMERIC(9,6)`, summing to
  exactly 100 per amendment.
- Double-entry, balanced by a deferred constraint trigger. **All ledger writes
  go through `post_journal_entry()`** (#5).
- Posted entries are immutable; corrections are reversing entries; closed years
  refuse writes.
- Every table carries `association_id` with an RLS policy (about 265 policies).
- Every financial mutation writes to an append-only `audit_log`
  (one exception: `redact_person()`, #30).
- Tax rates and thresholds live in `tax_parameters`.
- `SECURITY DEFINER` functions pin `search_path`; aggregates are computed by
  definer functions so a role that cannot read rows can still see a total (#23).

---

## 5. Who can do what today

Roles are **grants**, not a column; one person can hold several. Seven app roles
plus a separate platform admin.

| Role | Access |
|---|---|
| Board admin | Everything, including roles, bank connection, posting, email approval, Walkup billing, deletes |
| Board member | Full read, limited write, none of the admin steps |
| Accountant | Read financials and tax records; uploads in five categories; 90 days, renewable; sees only the Treasurer's and President's contact details on dues pages |
| Owner | Own unit's dues and statement, announcements, shared documents, repairs, budget (no actuals), published insurance summary |
| Property manager | Repairs powers plus read of units and people; contractor tax identity hidden; expires |
| Attorney | Only legal documents the board shares, and standing for shared units; expires |
| Observer | Owner view plus the Finances summary; expires |
| Platform admin | Doug only; `/admin/*`; outside any building |

- Officer positions (President, VP, Treasurer, Secretary, Director) are titles
  with terms; the Treasurer also carries the books duty, the Secretary approves
  announcement emails.
- Outside roles always have an end date; invites for non-owner roles last 3
  days and redeem only for the invitee's email.
- A building can never lose its last board admin who can sign in. Role changes
  and invites need a two-step code entered in the last 15 minutes.
- A 90-day access review revokes expired and sold-unit access.
- One login belongs to one building.

A plan to reduce this to two types is in `docs/specs/two-role-plan.md`.

---

## 6. How the main flows work

- **Getting in:** sign up (12+ character password), authenticator enrolment with
  ten recovery codes, onboarding creates the association, funds, chart of
  accounts, fiscal year and a 14-day trial. Invites are links the board shares
  by hand.
- **Bank to books:** connect a bank through Plaid; sync on demand, on opening
  the page when stale, and daily 18:00 UTC; it never posts by itself. A board
  member categorizes each transaction; posting writes one journal entry; unposting
  writes a reversing entry. Credit cards post to a payable (0093). Financial
  statements were redesigned 11-12; budget actuals now come from the ledger
  (0096) with day-based proration.
- **Dues:** yearly dues per unit; "Charge what's due" posts a receivable; late
  fees are proposed and confirmed per charge; owners file "I paid" reports;
  Additional Agreed Assessments (#45) on their own bar; property managers can be
  a unit's main email contact.
- **Online dues (new):** an owner pays the full open balance by ACH on Stripe's
  hosted page; the unit shows "paid online, pending deposit"; the ledger entry
  and Stripe fee post only when a board member confirms the payout in the bank
  feed. Failed payments clear the pending mark. Board admin connects Stripe.
- **Email:** templates plus ledger facts, no AI; batch approved by an admin (the
  Secretary for announcements); sent by a job through Resend with per-person,
  daily and hourly limits enforced in SQL.
- **Taxes:** the 60% and 90% tests read cash movements, not the income
  statement (#1, #3); both show their figures; rates come from `tax_parameters`;
  income accounts are confirmed as exempt or non-exempt by a board member; forms
  prefill only from a verified template; Walkup never files. Form 1096 was
  removed (#53).
- **Insurance, repairs, documents, announcements:** AI reads policies and
  documents but the board reviews every figure; repairs have emergency steps but
  **nobody is alerted to a new report**; documents are de-duplicated and filed by
  AI only for text-layer files; owners see only governing documents, minutes
  and financial statements by default.
- **Owner portal:** home with a money answer per unit, statement and PDF, how to
  pay, announcements, repairs, budget without actuals, published insurance
  summary, building contacts, optional Finances page.
- **Walkup's own billing:** one Stripe subscription per association; 14-day
  trial; Starter 2 to 6 units $19/mo or $190/yr, Building 7 to 12 $39/$390,
  Association 13 to 20 $59/$590; auto-renew switch, refund requests with a
  retention offer, tier changes at renewal, notices emailed by a daily job.
  `BILLING_ENFORCE` is off. Read-only mode is wired into the write actions (`guardWrite` / `guardWriteCurrent`, covered by `tests/unit/read-only-guard.test.ts`), so turning the switch on would take effect.

---

## 7. Pages

Staff navigation: Dashboard, Announcements; Finances & Dues (Bank Feed &
Transactions, Financial Statements, Budget & Spending, HOA Dues); Taxes &
Insurance; Building (Building & Owners, People & Access, Repairs & Upkeep, Find
a Contractor, Documents). Owners get Home, Statement, How to pay, Announcements,
Repairs, Budget, Building insurance, Your building, Documents, Your account.
Platform admin pages (`/admin/billing`, `/buildings`, `/partners`,
`/tax-templates`) have no link in the app. Public pages: landing, `/features`,
`/terms` (18 sections, not lawyer-reviewed), `/privacy`, `/security`,
`/policies/*`, `/form-1120-h`. `/test-space` is a sample-data layout page that is
linked in the staff sidebar on purpose (added 2026-11-12, with a test); it has no
access guard of its own.

---

## 8. Security architecture

- RLS is the real gate; a password-only session reads nothing.
- Service-role use is limited to a few unattended paths documented in DECISIONS
  (#28 bank sync, #36 email sending, #37 Plaid webhook, #41 Stripe webhook; the
  Connect webhook has its own endpoint, secret and allowlist per #57). The
  billing-notices cron also runs without a user; its key use was not checked.
- MFA recovery codes (salted scrypt, 5 wrong tries then a 15-minute lock); 12-hour
  idle timeout; CSP with nonce; sealed bank tokens; document text redacted before
  any model sees it (#25).
- Two security rounds are on file in `docs/security/`; residual items are in the
  10-16 snapshot.

---

## 9. Background jobs and webhooks

- **Cron:** 18:00 UTC bank sync and access clean-up; 15:00 UTC email rules and
  queue; 15:30 UTC billing notices. All need `CRON_SECRET`.
- **Webhooks:** Plaid, Stripe (subscriptions), Stripe Connect (dues), Resend.
- **Weekly:** GitHub dependency audit and end-of-life check.

---

## 10. Environments, as seen from the Supabase projects (2026-12-08)

| Project | Id | Migrations |
|---|---|---|
| Walkup Production | `oeqgtakyhtauldaebwcn` | Through **0098**, matching the repo. Includes 0097 (online dues), although DECISIONS #57 says "not yet on prod" |
| Walkup (dev) | `xhrivmdkrcfkhjyhkhye` | Through 0098 **plus** 0099 to 0104 (dues deposit ignores, due day, auto charge, auto match, auto statements, recategorize posted transaction) and `scheduled_charges`, `contractor_search_limit_25`, `utility_contractors` |

- **The repo has no migration files for the dev-only items.** Either that work is
  unpushed on another machine or branch, or those migrations were applied outside
  the repo, which breaks the rule that schema changes are migrations in git.
  Neither the repo nor the remote branches contain them.
- Version numbers differ between the two projects for the same migration; the
  names match.

---

## 11. Verification run for this document (2026-12-08)

| Check | Result |
|---|---|
| `tsc --noEmit` | Passed, no errors |
| `eslint` | 0 errors, 9 warnings (unused variables in `scripts/security/`) |
| `vitest run` | **285 files, 3,678 tests, all passed** (about 10 minutes, Node 22; the repo asks for 24) |
| Playwright | Not run |
| App launched | No |

---

## 12. Still open

- Stripe Connect set-up and a test-mode run; lawyer review of the Terms; both
  must precede turning on `DUES_PAYMENTS_ENABLED`.
- Founding offer: landing page says free for life; `FOUNDING` in `site-config.ts`,
  the Terms and billing code still say 12 months (#56).
- Read-only mode is wired in but off (`BILLING_ENFORCE`). Before turning it on: check `/admin/billing` for lapsed buildings and confirm the lapse notices go out (DECISIONS #44).
- No balance sheet, fiscal-year close screen or manual journal entry screen.
- No alert to the board when a repair is reported.
- Tax logic unreviewed by a CPA; deadlines, thresholds and field maps unverified.
- Dev-only migrations 0099 to 0104 and three more are missing from git.
- `CLAUDE.md` scope text and `README.md` are stale; CI does not run the tests.
