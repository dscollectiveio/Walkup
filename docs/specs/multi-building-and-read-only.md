# Plan: more than one building per login, and real read-only mode

Rows 1.032, 1.037 and 9.006. **Approved by Doug on 2026-12-25, all three questions yes. Part A is built and switched off (migration 0120, DECISIONS #70). Part B is built (migrations 0121 to 0123, DECISIONS #71 to #73).**

## Why this is its own project

Walkup assumes one building per login. About 57 files read the `associations` table, and many take the first row they
can see. If a login could see two buildings today, a page could show or save to the wrong one. That is the most serious
mistake this app could make, so the order below matters more than speed.

## Part A. Read-only mode that really blocks (do this first)

Today the check exists in the app (`assertCanWrite` in `src/lib/billing/entitlement.ts`) but nothing depends on it.

1. **Block in the database.** One function answers "can this building be changed right now". Tables with building
   records refuse new, changed and deleted rows while the answer is no.
2. **Always allowed:** viewing, downloading, choosing a plan, removing someone's access, changing your own password, and
   the daily bank balance. An owner's payment that Stripe has already taken must still be recorded.
3. **Notice stays:** 14 days of grace, and an email at least 7 days before. No email sent means no block.
4. **Fails open.** If billing can't be read, nothing is blocked.
5. **On screen:** one banner with the reason and a "Choose a plan" button; add and edit buttons switch off.
6. **Tests:** every blocked table refuses, every allowed action works, a building in grace is untouched.
7. **Switch:** stays off until Doug turns on `BILLING_ENFORCE`.

## Part B. More than one building

1. **Choose the building on the server.** The chosen building is kept with the sign-in session and checked against the
   person's roles on every request. It is never taken from a web address or a form.
2. **Narrow the database rules to the chosen building,** so a page that forgets to filter still can't see the other one.
3. **Go through every reader** and replace "the first building" with the chosen one. A test fails if a new one appears.
4. **Then** remove the rule that stops a login joining a second building, and let an invite add one.
5. **On screen:** the building's name in the header becomes a switcher, only for people with two or more. Money forms
   name the building they save to.
6. **Billing:** each building has its own plan. No second free trial (already decided).
7. **Tests:** one person with two buildings, on every table: can't read, save, upload, export or email across them.

## Order and stopping points

1. Part A, switched off. Review.
2. Part B steps 1 to 3 with everyone still on one building. Nothing should look different. Review.
3. Security review of the two-building tests.
4. Part B steps 4 to 6.

## Questions for Doug

1. Build Part A before Part B? **Recommend yes:** it is smaller and protects paid plans.
2. In read-only mode, can owners still pay dues online? **Recommend yes:** the building shouldn't lose income.
3. Can someone be a board admin in one building and an owner in another? **Recommend yes:** roles are already per
   building.
