import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAMPLE_BANK, SAMPLE_START, SAMPLE_UNITS, sampleTotals } from "@/lib/sample/building";
import { TERMS_VERSION } from "@/lib/legal/terms-version";

const read = (p: string) => readFileSync(p, "utf8");

describe("the sample building", () => {
  it("adds up, and its dues match its bank", () => {
    const t = sampleTotals();
    expect(t.balance).toBeCloseTo(SAMPLE_START + SAMPLE_BANK.reduce((n, l) => n + l.amount, 0), 2);
    expect(SAMPLE_UNITS.reduce((n, u) => n + u.paid, 0)).toBe(t.moneyIn);
    expect(t.owed).toBe(325);
  });
  it("says MOCK DATA outside any one view, and never reads the database", () => {
    const page = read("src/app/sample/page.tsx");
    expect(page.indexOf("MOCK DATA")).toBeLessThan(page.indexOf('view === "money" ?'));
    expect(page + read("src/lib/sample/building.ts")).not.toMatch(/supabase|use server|<form/);
  });
});

describe("before two-step", () => {
  const proxy = read("src/lib/supabase/proxy.ts");
  it("opens only the sample, the first choice and the setup of an empty building", () => {
    const line = proxy.slice(proxy.indexOf("const BEFORE_TWO_STEP_PATHS"));
    expect(line.slice(0, line.indexOf(";"))).toBe('const BEFORE_TWO_STEP_PATHS = ["/welcome", "/sample", "/onboarding", "/setup/building", "/api/address"]');
  });
  it("never applies to an account that has an authenticator, or to someone joining by invite", () => {
    expect(proxy).toContain('const beforeTwoStep = mfaTarget === "/account/mfa";');
    expect(proxy).toContain("if (beforeTwoStep && !pendingInvite) {");
  });
  it("asks the database whether a remembered device counts, never the cookie alone", () => {
    expect(proxy).toContain('supabase.rpc("session_is_aal2")');
    expect(proxy).toContain("challengeCleared = vouched === true;");
  });
  it("wants a fresh code for a bank connection, on the server", () => {
    const a = read("src/app/bank-feed/actions.ts");
    const fn = a.slice(a.indexOf("export async function createLinkToken("), a.indexOf("linkTokenCreate("));
    expect(fn).toContain("freshSignInError");
  });
});

it("the Terms version a sign-up records is the one on the Terms and Privacy pages", () => {
  for (const p of ["src/app/terms/page.tsx", "src/app/privacy/page.tsx"]) expect(read(p)).toContain(`Last updated ${TERMS_VERSION}.`);
});
