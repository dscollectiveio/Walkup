# Billing setup checklist (for Doug)

Everything that does not need your Stripe account is built and switched off
(see "Built so far" in `docs/specs/subscriptions-plan.md`). Until you flip
`BILLING_ENABLED`, nobody sees any change: every existing building is comped
"Early access", and the billing pages say Walkup is free during early access.

Do the steps in order. Test mode first; live mode only after it all works.

## 1. Before anything in Stripe

- [x] Approve the new service-role entry point (the Stripe webhook, plan 2.6).
      Approved 2026-10-16 as DECISIONS #41.
- [x] Apply `supabase/migrations/0062_billing.sql` to production. Done
      2026-10-16; all 4 buildings comped "Early access".
- [x] Your `platform_admins` row exists in production (checked 2026-10-16).
- [x] `LEGAL_ADDRESS` is set: 2158 N Damen Ave #4, Chicago, Illinois 60647.

## 2. Stripe, in TEST mode

- [ ] Create the Stripe account for DS Collective LLC. Turn on two-step login.
      Settings > Public details: statement descriptor `WALKUP HOA`, support
      email `support@walkuphoa.com`, Terms URL `https://www.walkuphoa.com/terms`
      and Privacy URL `https://www.walkuphoa.com/privacy` (Checkout's
      required Terms checkbox needs the Terms URL set).
- [ ] Products > create three products with a monthly and a yearly recurring
      price each (current landing prices; change them if you decide otherwise):
      - Starter (2 to 6 units): $19/month, $190/year
      - Building (7 to 12 units): $39/month, $390/year
      - Association (13 to 20 units): $59/month, $590/year
      Copy each price id (`price_...`).
- [ ] Settings > Billing > Customer portal: allow updating the payment method,
      viewing invoices, and cancelling **at end of period**. Do **not** allow
      switching plans (the tier follows the unit count). Set the default return
      link to `https://www.walkuphoa.com/billing`.
- [ ] Settings > Billing > Subscriptions and emails: turn on receipts,
      failed-payment emails and card-expiring emails, and Smart Retries.
- [ ] Developers > API keys: create a **restricted key** with write access to
      Checkout Sessions, Customers, Customer portal sessions and
      Subscriptions, and read access to Prices and Invoices. Use it as
      `STRIPE_SECRET_KEY`.
- [ ] Developers > Webhooks > Add endpoint:
      `https://www.walkuphoa.com/api/stripe/webhook`, events:
      - `checkout.session.completed`
      - `customer.subscription.created`
      - `customer.subscription.updated`
      - `customer.subscription.deleted`
      - `invoice.paid`
      - `invoice.payment_failed`
      Copy its signing secret (`whsec_...`).
- [ ] Decide on sales tax with the CPA (Chicago lease transaction tax); turn on
      Stripe Tax only if told to.

## 3. Vercel environment variables (Production; Preview too if you test there)

Names only; values from Stripe. All server only, none start with `NEXT_PUBLIC_`.

| Name | Value |
|---|---|
| `STRIPE_SECRET_KEY` | the restricted key (`rk_test_...` now, `rk_live_...` later) |
| `STRIPE_WEBHOOK_SECRET` | the endpoint's `whsec_...` |
| `STRIPE_PRICE_STARTER_MONTH`, `STRIPE_PRICE_STARTER_YEAR` | price ids |
| `STRIPE_PRICE_BUILDING_MONTH`, `STRIPE_PRICE_BUILDING_YEAR` | price ids |
| `STRIPE_PRICE_ASSOCIATION_MONTH`, `STRIPE_PRICE_ASSOCIATION_YEAR` | price ids |
| `STRIPE_PRICE_EXTRA_UNIT_MONTH`, `STRIPE_PRICE_EXTRA_UNIT_YEAR` | price ids for one unit above 20: $2.50 a month and $25 a year, per unit. Until both are set, a building above 20 units cannot check out. A plan bought before a building grows is not changed by itself: add or change the extra-unit line in Stripe after the 30 days' notice. |
| `BILLING_ENABLED` | leave unset until step 4 |
| `BILLING_ENFORCE` | leave unset until step 6 |

`SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_URL` are already set in
Production; the webhook uses them through its five-function allowlist. A live
key is refused anywhere except `VERCEL_ENV=production`.

## 4. Try it in test mode

- [ ] Set `BILLING_ENABLED=1` and redeploy. (Existing buildings are comped, so
      their board admins see "complimentary access" and no button.)
- [ ] On `/admin/billing`, end the comp on a test building (or use a fresh
      sign-up, which gets a 30-day trial).
- [ ] As that building's board admin, open `/billing`, Choose a plan, pay with
      Stripe's test card `4242 4242 4242 4242`. Back on `/billing` the plan
      should show within a minute. Check Developers > Webhooks shows 200s.
- [ ] Try a declined card (`4000 0000 0000 0341` to fail a renewal), the
      portal (Manage billing), and cancelling. Use Stripe test clocks to move
      through renewal, a failed payment and cancellation.
- [ ] If a webhook was missed, use "Refresh from Stripe" on `/admin/billing`.
- [ ] Give the test building its comp back when done.

## 5. Before going live

- [ ] Billing terms in `src/app/terms/page.tsx` (section 7), Stripe named in the
      Privacy Policy, landing copy changed from "free during early access" to
      the trial wording, `docs/OFFBOARDING.md` row for Stripe. Not done yet: they
      are copy you should approve, ideally after a lawyer reads the terms.
- [ ] Tell existing buildings what is coming, personally.
- [ ] Repeat step 2 in **live** mode (products, prices, portal, restricted key,
      webhook endpoint) and replace the six price ids, the key and the webhook
      secret in Production. Same webhook URL.

## 6. Later: read-only mode

- [ ] Before setting `BILLING_ENFORCE=1`, look at `/admin/billing` for buildings
      whose trial already ended while billing was off (anyone who signed up
      since 0062). Extend their trial or comp them first.
- [x] The database refuses changes for a read-only building (migration 0120).
- [ ] Then set `BILLING_ENFORCE=1` and redeploy. The daily billing run (15:30 UTC)
      copies the switch into the database, so it takes effect at the next run.
      Turning it off works the same way. To turn it off at once, run
      `select public.set_read_only_enforced(false);` in the Supabase SQL editor.

## Open decisions (plan Part 3) and the defaults used

| # | Decision | Default built |
|---|---|---|
| 1 | Provider | Stripe (hosted Checkout and Portal, no card data on our pages) |
| 2 | Prices | Tiers by unit count from `PLANS` in `site-config.ts`; above 20 units: "email sales" |
| 3 | Founding offer | Now "free for the first 25 associations" on the site. Not built as a mechanism: comp each one on /admin/billing, and decide how long it lasts |
| 4 | Trial | 30 days, no card, once per account email, starts when a building is created (`0118` trigger, `TRIAL_DAYS`). Choosing a plan during the trial keeps the free days: Stripe charges when the trial ends |
| 5 | Early-access buildings | Comped "Early access" with no end date; you can set an end date per building |
| 6 | Grace period | 14 days after the first failed payment or after a trial or plan ends (`GRACE_DAYS`) |
| 7 | What read-only pauses | Nothing yet: enforcement is off and not wired into actions |
| 8 | After cancelling | Data stays, view and download always available; no deletion built |
| 9 | Payment methods | Whatever you enable in Stripe (card by default; ACH can be turned on there) |
| 10 | Sales tax | Off; ask the CPA |
| 11 | Refunds and changes | Cancel at period end via the portal; tier changes by hand at renewal |
| 12 | Who can pay | Board admins only; board members see status only |
| 13 | Comp codes | Not built; comp each building by hand on `/admin/billing` |
| 14 | Enforcement depth | App-level only, off by default |
| 15 | Billing emails | Stripe sends receipts and failed-payment emails |
| 16 | Fifth service-role path | Built, needs your approval (step 1) |
| 17 | Business details | Needed from you: address, descriptor, support email (step 2) |
