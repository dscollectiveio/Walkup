import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The bank balance has one connection to Plaid and one place it is kept (migration 0109). Every screen reads the
 * stored figure; none of them asks the bank, and no other sync writes a balance.
 */
const SRC = path.resolve(import.meta.dirname, "../../src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}
const files = walk(SRC).map((f) => ({ rel: path.relative(SRC, f).split(path.sep).join("/"), src: readFileSync(f, "utf8") }));
const using = (re: RegExp) => files.filter((f) => re.test(f.src)).map((f) => f.rel).sort();

describe("the bank balance has one connection", () => {
  it("only refresh-balances.ts asks Plaid for a balance", () => {
    expect(using(/accountsBalanceGet|accountsGet\(/)).toEqual(["lib/plaid/refresh-balances.ts"]);
  });
  it("only refresh-balances.ts writes a balance, and no sync does", () => {
    expect(using(/storeBankBalances\(/).filter((f) => f !== "lib/bank/balances-store.ts")).toEqual(["lib/plaid/refresh-balances.ts"]);
    expect(using(/record_bank_balances/)).toEqual(["lib/bank/balances-store.ts"]);
  });
  it("refresh-balances.ts is called only by the button, the first connect and the six-hourly run", () => {
    expect(using(/refreshConnectionBalances\(/).filter((f) => f !== "lib/plaid/refresh-balances.ts")).toEqual([
      "app/api/cron/refresh-balances/route.ts",
      "app/bank-feed/actions.ts",
    ]);
  });
  it("every screen reads the stored figure from the one table", () => {
    expect(using(/from\("bank_account_balances"\)/)).toEqual(["app/bank-feed/balances.tsx", "app/bank-feed/page.tsx", "app/setup/bank/actions.ts", "app/setup/bank/page.tsx", "lib/bank/position.ts"]);
  });
});
