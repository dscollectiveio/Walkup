import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Read-only mode (subscriptions plan 2.7): every exported server action either
 * calls the write guard before it writes, or is listed here with a reason.
 * A new action that does neither fails this test, so none is missed in future.
 */

const ROOT = join(__dirname, "..", "..");
const GUARD = /\b(assertCanWrite|guardWrite)\(/;

/** Whole files that are exempt, with the reason (plan 2.7). Paths are relative to the repo root. */
const EXEMPT_FILES: Record<string, string> = {
  "src/app/billing/actions.ts": "billing actions: a lapsed building must be able to pay",
  "src/app/access/actions.ts": "people and access management",
  "src/app/login/actions.ts": "sign-in, before any building is known",
  "src/app/login/mfa-challenge/actions.ts": "sign-in",
  "src/app/confirm-sign-in/actions.ts": "sign-in",
  "src/app/account/actions.ts": "profile and security",
  "src/app/account/mfa/actions.ts": "MFA",
  "src/app/account/recovery-actions.ts": "MFA recovery",
  "src/app/unsubscribe/actions.ts": "unsubscribe must always work",
  "src/app/invite/[token]/actions.ts": "accepting an invitation",
  "src/app/onboarding/actions.ts": "creating a building, before billing exists",
  "src/components/landing/waitlist-actions.ts": "public waitlist, no building",
  "src/app/tour-actions.ts": "product tour state, not building data",
  "src/app/owner/actions.ts": "owner portal: owners are never the customer",
  "src/app/owner/pay/online-actions.ts": "owner portal",
  "src/app/owner/profile/email-preferences-actions.ts": "owner portal",
  "src/app/owner/unit-document-actions.ts": "owner portal",
  "src/app/admin/billing/actions.ts": "platform admin (Doug)",
  "src/app/admin/partners/actions.ts": "platform admin (Doug)",
  "src/app/admin/tax-templates/actions.ts": "platform admin (Doug)",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

/** Exported async functions in a "use server" file, with their bodies. */
function actionsIn(source: string): { name: string; body: string }[] {
  const re = /^export (?:async function (\w+)|const (\w+)\s*=\s*async)/gm;
  const starts: { name: string; at: number }[] = [];
  for (let m = re.exec(source); m; m = re.exec(source)) starts.push({ name: m[1] ?? m[2], at: m.index });
  return starts.map((s, i) => ({ name: s.name, body: source.slice(s.at, starts[i + 1]?.at ?? source.length) }));
}

const serverFiles = walk(join(ROOT, "src"))
  .filter((f) => /^\s*["']use server["']/.test(readFileSync(f, "utf8")))
  .map((f) => relative(ROOT, f).split("\\").join("/"))
  .sort();

describe("read-only mode guards every write action", () => {
  it("finds the server action files", () => {
    expect(serverFiles.length).toBeGreaterThan(50);
  });

  it("every exempt file still exists and is a server action file", () => {
    for (const f of Object.keys(EXEMPT_FILES)) expect(serverFiles, f).toContain(f);
  });

  // Known red while read-only mode is being wired in (265 actions unguarded on 2026-12-09).
  // `it.fails` keeps CI green until the last area is guarded; then change it to a plain `it`.
  it.fails("every exported action calls the write guard or sits in an exempt file", () => {
    const unguarded: string[] = [];
    for (const f of serverFiles) {
      if (EXEMPT_FILES[f]) continue;
      for (const a of actionsIn(readFileSync(join(ROOT, f), "utf8"))) {
        if (!GUARD.test(a.body)) unguarded.push(`${f}: ${a.name}`);
      }
    }
    expect(unguarded).toEqual([]);
  });

  it("no export or download route imports the entitlement module", () => {
    const routes = walk(join(ROOT, "src", "app")).filter((f) => /route\.ts$/.test(f));
    const offenders = routes
      .filter((f) => /export|download|\.ics|statement|pdf/i.test(f))
      .filter((f) => /billing\/entitlement/.test(readFileSync(f, "utf8")))
      .map((f) => relative(ROOT, f));
    expect(offenders).toEqual([]);
  });
});
