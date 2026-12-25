import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient, getUser } from "@/lib/supabase/server";
import { AddMoreDetails, WizardFrame, wizardButton, wizardError } from "@/components/setup/wizard";
import { money } from "@/components/ui";
import { buildingTodayIso, longDate, syncedAgo } from "@/lib/dates";
import { bankStep, booksYearStart, earliestStart, looksLikeSavings } from "@/lib/setup/bank";
import { freshSignInError } from "@/lib/security/fresh-signin";
import { AccountsForm } from "./accounts-form";
import { ConnectScreen } from "./connect-screen";
import { HistoryWait } from "./history-wait";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up your bank | Walkup" };

const TOTAL = 2;
const inlineLink = "text-ink underline underline-offset-2 hover:no-underline";

/**
 * The Bank wizard: connect, say which account is savings, then the money. The screen comes from what is saved, so coming
 * back from the bank's own site, or a day later, lands in the right place.
 */
export default async function BankSetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (!(await getUser())) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase
    .from("associations")
    .select("id, fiscal_year_end_month, books_start_on")
    .order("created_at")
    .order("id")
    .limit(1);
  const building = data?.[0];
  if (!building) redirect("/onboarding");
  const { data: isAdmin } = await supabase.rpc("has_role_in", { assoc: building.id, roles: ["board_admin"] });
  if (isAdmin !== true) redirect("/bank-feed");

  const { data: connections, error } = await supabase
    .from("bank_connections")
    .select("id, institution_name, status, history_complete_at")
    .eq("association_id", building.id)
    .neq("status", "disconnected")
    .order("created_at");
  if (error) throw new Error("Bank connections could not be loaded");

  const today = buildingTodayIso();
  const endMonth = Number(building.fiscal_year_end_month ?? 12);
  const startOn = (building.books_start_on as string | null) ?? booksYearStart(endMonth, today);

  if (connections.length === 0) {
    // Even on a remembered device, connecting a bank starts with a code (1.019).
    if (await freshSignInError(supabase)) redirect(`/confirm-sign-in?next=${encodeURIComponent("/setup/bank")}&why=bank`);
    const [{ data: entries }, { count: years }] = await Promise.all([
      supabase.from("journal_entries").select("id").eq("association_id", building.id).limit(1),
      supabase.from("fiscal_years").select("id", { count: "exact", head: true }).eq("association_id", building.id),
    ]);
    const earliest = earliestStart(today);
    return (
      <WizardFrame
        area="Bank"
        step={1}
        total={TOTAL}
        title="Connect your bank"
        hint="See what came in and what went out. Walkup can look, but it can never move money."
      >
        <ConnectScreen
          endMonth={endMonth}
          startOn={startOn < earliest ? earliest : startOn}
          earliest={earliest}
          today={today}
          yearLocked={(entries?.length ?? 0) > 0 || (years ?? 0) > 1}
        />
        <div className="mt-4 space-y-2 text-[13px] leading-relaxed text-mute">
          <p>You sign in at your bank, through Plaid. Walkup never sees or stores your bank password.</p>
          <details>
            <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold text-ink underline underline-offset-4">What Walkup can see</summary>
            <p>
              Your account names, the last four digits, balances and transactions, only to keep the association&rsquo;s books. A
              board admin can disconnect at any time, which closes the connection at Plaid. Transactions already brought in stay
              in the association&rsquo;s books.
            </p>
          </details>
          <p>
            See our <Link href="/privacy" className={inlineLink}>Privacy Policy</Link> and{" "}
            <a href="https://plaid.com/legal/#end-user-privacy-policy" target="_blank" rel="noopener noreferrer" className={inlineLink}>
              Plaid&rsquo;s End User Privacy Policy
            </a>
            .
          </p>
        </div>
      </WizardFrame>
    );
  }

  const ids = connections.map((c) => c.id as string);
  const [{ data: balances, error: balanceError }, { data: kinds }, { data: funds }, { data: nicknames }] = await Promise.all([
    supabase
      .from("bank_account_balances")
      .select("bank_connection_id, plaid_account_id, name, mask, account_subtype, current_balance, as_of")
      .in("bank_connection_id", ids)
      .eq("account_type", "depository")
      .order("name"),
    supabase.from("bank_account_funds").select("plaid_account_id, fund_id").in("bank_connection_id", ids),
    supabase.from("funds").select("id, kind").eq("association_id", building.id),
    supabase.from("bank_account_nicknames").select("plaid_account_id, nickname").in("bank_connection_id", ids),
  ]);
  if (balanceError) throw new Error("Bank balances could not be loaded");
  const reserveId = funds?.find((f) => f.kind === "reserve")?.id;
  const chosen = new Map((kinds ?? []).map((k) => [k.plaid_account_id as string, k.fund_id as string]));
  const nickname = new Map((nicknames ?? []).map((n) => [n.plaid_account_id as string, n.nickname as string]));
  const accounts = balances.map((b) => {
    const id = b.plaid_account_id as string;
    const savings = chosen.has(id) ? chosen.get(id) === reserveId : looksLikeSavings({ name: b.name as string, subtype: b.account_subtype as string | null });
    return {
      id,
      name: nickname.get(id) ?? (b.name as string),
      mask: b.mask as string | null,
      balance: b.current_balance === null ? null : Number(b.current_balance),
      kind: savings ? ("savings" as const) : ("everyday" as const),
    };
  });

  const asked = (await searchParams).step;
  const next = bankStep({ connected: true, cashAccounts: accounts.length, answered: accounts.filter((a) => chosen.has(a.id)).length });
  const step = (asked === "accounts" && accounts.length > 1) || (asked === "done" && next !== "accounts") ? asked : next;

  if (step === "accounts") {
    return (
      <WizardFrame
        area="Bank"
        step={2}
        total={TOTAL}
        title="Which is everyday and which is savings?"
        hint="Everyday money pays the bills. Savings is money set aside for big repairs."
      >
        <AccountsForm accounts={accounts} />
      </WizardFrame>
    );
  }

  const broken = connections.filter((c) => c.status === "error");
  const waiting = connections.some((c) => c.status === "active" && !c.history_complete_at);
  const complete = connections.every((c) => c.history_complete_at);
  const { data: summaryRows, error: summaryError } = complete
    ? await supabase.rpc("bank_money_summary", { p_association_id: building.id, p_from: startOn })
    : { data: null, error: null };
  const summary = summaryRows?.[0] as { money_in: string; money_out: string; transactions: number; first_on: string | null; last_on: string | null } | undefined;
  const known = accounts.filter((a) => a.balance !== null);
  const asOf = balances.map((b) => b.as_of as string).sort()[0];
  const names = [...new Set(connections.map((c) => c.institution_name as string))].join(" and ");

  return (
    <WizardFrame
      area="Bank"
      total={TOTAL}
      title="Here is your money"
      hint={`Straight from ${names}.`}
      backHref={accounts.length > 1 ? "/setup/bank?step=accounts" : undefined}
    >
      <div className="space-y-4">
        {broken.length > 0 ? (
          <p className={wizardError}>
            {broken.map((c) => c.institution_name).join(" and ")} {broken.length === 1 ? "needs" : "need"} you to sign in again, so this may be out of date.{" "}
            <Link href="/bank-feed" className="font-semibold underline underline-offset-2">Reconnect</Link>
          </p>
        ) : null}
        <div className="rounded-lg bg-fill p-4">
          {known.length > 0 ? (
            <>
              <p className="text-[13px] text-mute">In the bank</p>
              <p className="text-[30px] font-bold leading-tight tabular-nums text-ink">{money(known.reduce((sum, a) => sum + Math.round(a.balance! * 100), 0) / 100)}</p>
              <p className="mt-0.5 text-[13px] text-mute">Balance {syncedAgo(asOf ?? null).replace(/^synced /, "checked ")}</p>
              {accounts.length > 1 ? (
                <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
                  {accounts.map((a) => (
                    <li key={a.id} className="flex items-baseline justify-between gap-4 text-[14px] text-ink">
                      <span className="min-w-0">
                        {a.name}
                        {a.mask ? ` ••${a.mask}` : ""} <span className="text-mute">· {a.kind === "savings" ? "Savings" : "Everyday"}</span>
                      </span>
                      <span className="shrink-0 tabular-nums">{a.balance === null ? "Not sent yet" : money(a.balance)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <p className="text-[15px] text-ink">Your bank hasn&rsquo;t sent a balance yet. Walkup asks again every six hours.</p>
          )}
        </div>
        {waiting ? (
          <HistoryWait />
        ) : summary && Number(summary.transactions) > 0 ? (
          <div className="rounded-lg border border-line p-4">
            <p className="text-[13px] text-mute">Since {longDate(startOn)}</p>
            <dl className="mt-2 grid grid-cols-2 gap-4">
              <div>
                <dt className="text-[13px] font-semibold text-ink">Money in</dt>
                <dd className="text-[20px] font-bold tabular-nums text-ink">{money(summary.money_in)}</dd>
              </div>
              <div>
                <dt className="text-[13px] font-semibold text-ink">Money out</dt>
                <dd className="text-[20px] font-bold tabular-nums text-ink">{money(summary.money_out)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[13px] leading-relaxed text-mute">
              From your bank, before any sorting. {Number(summary.transactions)} {Number(summary.transactions) === 1 ? "transaction" : "transactions"},{" "}
              {longDate(summary.first_on!)} to {longDate(summary.last_on!)}.
              {accounts.length > 1 ? " Moves between your own accounts count in both." : ""}
            </p>
          </div>
        ) : summary ? (
          <p className="rounded-lg border border-line p-4 text-[14px] text-ink">Your bank has no transactions since {longDate(startOn)}.</p>
        ) : summaryError ? (
          <p className={wizardError}>Money in and money out couldn&rsquo;t be loaded. Reload the page to try again.</p>
        ) : null}
      </div>
      <div className="mt-6">
        <Link href="/setup/dues" className={wizardButton}>Next: set up dues</Link>
        <p className="mt-2 text-center text-[13px] text-mute">See who has paid and who owes.</p>
        <p className="mt-1 text-center">
          <Link href="/" className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-ink underline underline-offset-4 hover:no-underline">Go to Home</Link>
        </p>
      </div>
      <AddMoreDetails
        items={[
          { label: "Sort your transactions", href: "/bank-feed" },
          { label: "Starting balance", href: "/bank-feed#starting-balance" },
          { label: "Past transactions", href: "/building/import" },
          { label: "Budget", href: "/budget" },
          { label: "Add another bank", href: "/bank-feed" },
        ]}
      />
    </WizardFrame>
  );
}
