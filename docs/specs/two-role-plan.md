# Plan: reduce Walkup to two access types, Admin and Owner (draft, 2026-12-08)

**Status: decided 2026-12-09 (DECISIONS #59). Nothing built.** It supersedes parts of
DECISIONS #6, #43, #47, #48, #49 and #50 and the role table in `CLAUDE.md`.
Decisions: board members fold into Admin; accountant keeps a read-only expiring
login (option A); property manager, attorney and observer are retired; officer
positions stay as titles.

## What changes

- Today: board admin, board member, accountant, property manager, attorney,
  observer, owner (seven app roles), plus platform admin (Doug only).
- Proposed: **Admin** and **Owner**. Platform admin stays separate and is not
  called "Admin" anywhere in the app.
- Roles remain grants, so one person can be both (every board member is also an
  owner).

## Decisions needed before building

1. **Board member:** fold into Admin (recommended) or fold into Owner.
2. **Accountant:** options
   - A. Keep as a time-boxed, read-only grant, shown as "Admin (read-only,
     expires)". Effectively a third type, but the safest.
   - B. Drop the login. The accountant gets the existing year-end package
     (Excel, PDF, trial balance, general ledger) by email draft.
   - C. Make them Admin. Not recommended.
3. **Property manager, attorney, observer:** retire (recommended). Observer is an
   owner with the Finances page, which the board can already switch on for all
   owners. Attorney access can be replaced by sharing a file outside Walkup.
   Property managers keep working as a unit's main email contact (#45), which
   needs no login.
4. **Officer positions:** keep as titles (recommended).

## Page access under the new model

Admin means everything a board admin has today, for every Admin.
Owner means what an owner has today. "own" is the person's own unit only.

| Page | Admin | Owner | Today |
|---|:-:|:-:|---|
| `/` Dashboard | ✓ | redirects to `/owner` | BA, BM, Acct |
| `/owner` Home | ✓ own unit | ✓ own | Own, Obs |
| `/owner/statement`, `/owner/pay`, `/owner/profile` | ✓ own unit | ✓ own | Own, Obs |
| `/owner/building` | ✓ | ✓ | Own, Obs |
| `/owner/finances` (if the board switched it on) | ✓ | ✓ | Own, Obs |
| `/announcements` list and detail | ✓ | ✓ | all |
| `/announcements/new`, `/[id]/edit` | ✓ | | BA, BM |
| `/repairs` list, `/maintenance/[id]` | ✓ | ✓ own and shared-area | BA, BM, PM, Acct, Obs, Own |
| `/repairs/report` | ✓ | ✓ | BA, BM, PM, Own |
| `/repairs?view=upkeep`, `/repairs/upkeep/[id]` | ✓ | | BA, BM, PM, Acct (read) |
| `/repairs?view=bills` | ✓ | | BA, BM |
| `/repairs/find`, `/contractors/[id]` | ✓ | | BA, BM (Acct, PM read) |
| `/repairs/emergency-info` | ✓ | | BA, BM |
| `/budget` | ✓ with actuals | ✓ no actuals | BA, BM, Acct, Obs, Own |
| `/insurance` | ✓ | ✓ published summary only | BA, BM, Acct, Obs, Own |
| `/insurance/*` sub-pages (policies, quotes, claims, import, facts, owner summary, compare, sheet) | ✓ | | BA, BM, Acct (read) |
| `/documents`, `/documents/[id]` | ✓ all | ✓ shared and own unit | all, scoped |
| `/account` (profile, security, notifications, privacy) | ✓ | ✓ | all |
| `/account?tab=billing`, `/billing` | ✓ | | BA |
| `/account/mfa`, `/confirm-sign-in`, `/login/mfa-challenge` | ✓ | ✓ | all |
| `/bank-feed`, `/bank-feed/oauth` | ✓ | | BA post; BM, Acct read |
| `/financial-statements` | ✓ | | BA, BM, Acct |
| `/ledger` | ✓ | | BA, BM, Acct |
| `/dues`, `/dues/email`, `/dues/send/[batch]`, `/dues/statements` | ✓ | | BA, BM, Acct (read) |
| `/collections`, `/delinquency` (redirect) | ✓ | | BA, BM, Acct, Att (shared units) |
| `/tax`, `/tax/forms/[id]` | ✓ | | BA, BM, Acct |
| `/building`, `/building/import/*` | ✓ | | BA, BM, PM (read); import BA |
| `/access` People & Access | ✓ | | BA, BM |
| `/admin/billing`, `/admin/buildings`, `/admin/partners`, `/admin/tax-templates` | platform admin only | | Platform admin |
| `/maintenance`, `/bills`, `/upkeep-schedule`, `/contractors` (redirects) | follow target | follow target | |
| `/` landing, `/features`, `/terms`, `/privacy`, `/security`, `/policies/*`, `/form-1120-h` | public | public | everyone |
| `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/invite/[token]`, `/unsubscribe/[token]`, `/onboarding` | any | any | everyone |
| `/test-space` (sample-data layout page, in the staff sidebar, no guard of its own) | ✓ | | staff |

Keys for "Today": BA board admin, BM board member, Acct accountant, PM property
manager, Att attorney, Obs observer, Own owner.

## Phases (rough effort, not measured)

1. **Decide and record** (a day). New decision record; ask the lawyer whether
   the Terms and access-controls policy wording need changes.
2. **Tests first** (1 to 2 days). Add an access-matrix test from the table above
   and the "owner cannot read another owner's balance" test, and watch them fail
   or pass against current behavior.
3. **App only, reversible** (2 to 3 days). One Admin label in the role pickers,
   sidebar, tour, "see what a role sees" preview, features page and policy
   pages. No database change. Stop granting retired roles.
4. **Migrate grants** (1 day plus a production data check). Convert board members
   to board admin; decide each accountant, manager, attorney and observer grant
   by name. Read-only count first on production.
5. **Database clean-up, later and separately** (several days). About 165 literal
   board-admin references and 265 policies sit across 61 migrations. Do not drop
   enum values in the same release; make helper functions treat both the same,
   then retire policies one migration at a time with tests.
6. **Docs.** Update `CLAUDE.md`, `README.md`, DECISIONS and the structure
   document.

Full removal is roughly one to two focused weeks. Phase 3 alone delivers the
simpler product.

## Caveats and concerns

- **Outside roles exist to give small, expiring access.** With only Admin and
  Owner, an accountant or manager must get far too much (Admin) or too little
  (Owner). The accountant is part of the product's core handoff.
- **Merging board member into Admin removes separation of duties.** Every board
  member could post and unpost bank transactions, delete, approve email, connect
  the bank, change roles and manage billing. In a 2 to 6 unit building the board
  is small, but this is an accounting-control change and the product is built to
  be defensible.
- **It contradicts settled decisions.** Raise it; do not silently deviate.
- **Built-in protections depend on non-admin roles.** Accountant contact masking
  (#50), hiding contractor tax identity from managers (#49), the accountant
  document categories (#47), attorney shares (#48) all disappear or must be
  rebuilt if those people become Admin.
- **Expiry machinery.** The 90-day expiry, extend button, access review and
  invite expiry exist for timed roles. If outside people become permanent
  Admins, those protections stop applying to them.
- **Naming clash.** "Admin" would collide with the platform admin (Doug) and the
  database role `board_admin`.
- **Existing data.** Real grants of the retired roles are on production. I have
  not read them; check counts and names before migrating.
- **Published words.** The Terms, security policy, features page and in-app help
  describe the roles. The Terms have not been reviewed by a lawyer.
- **Slice 5 vendor links and property-manager positioning** (the landing page
  says managed communities are not yet a fit) would be harder to add later.
- **Reversibility.** Phase 3 can be undone; phase 5 cannot easily be.
