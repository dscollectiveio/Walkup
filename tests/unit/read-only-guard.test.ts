import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Read-only mode (subscriptions plan 2.7): every exported server action either
 * calls the write guard before it writes, or is listed here with a reason.
 * A new action that does neither fails this test, so none is missed in future.
 */

const ROOT = join(__dirname, "..", "..");
const GUARD = /\b(assertCanWrite|guardWrite|guardWriteCurrent)\(/;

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
  "src/app/admin/buildings/[id]/actions.ts": "platform admin (Doug)",
  "src/app/admin/partners/actions.ts": "platform admin (Doug)",
  "src/app/admin/tax-templates/actions.ts": "platform admin (Doug)",
};

/**
 * Actions that change nothing in the building, so read-only mode must not block them.
 * Key is "path: actionName"; the value says why. Add an entry only after reading the action.
 */
const READS: Record<string, string> = {
  "src/app/announcements/actions.ts: markAnnouncementRead": "an owner marks their own read receipt; owners are never blocked",
  "src/app/bills/actions.ts: recentExpensesForBill": "reads recent expenses, writes nothing",
  "src/app/building/unit-documents-actions.ts: listUnitDocuments": "lists documents, writes nothing",
  "src/app/documents/actions.ts: getDownloadUrl": "a download link; downloads are never blocked",
  "src/app/dues/unit-timeline-actions.ts: loadUnitTimeline": "reads one unit's history for the timeline; changes nothing",
  "src/app/documents/notice-actions.ts: markOwnerDocumentsSeen": "an owner's own seen marker; owners are never blocked",
  "src/app/dues/email-actions.ts: previewRuleRecipients": "previews who a rule would email, sends nothing",
  "src/app/maintenance/actions.ts: recentExpensesForTicket": "reads recent expenses, writes nothing",
  "src/app/maintenance/actions.ts: ownerNoticeRecipients": "reads who would be told, writes nothing",
  "src/app/maintenance/actions.ts: markRepairsSeen": "an owner's own seen marker; owners are never blocked",
  "src/app/repairs/problem-actions.ts: loadProblemPanel": "loads a panel, writes nothing",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

/** Every top-level function in a file (exported or not), with its body. */
function functionsIn(source: string): { name: string; body: string; exported: boolean }[] {
  const re = /^(export )?(?:async function (\w+)|function (\w+)|const (\w+)\s*=\s*async)/gm;
  const starts: { name: string; at: number; exported: boolean }[] = [];
  for (let m = re.exec(source); m; m = re.exec(source)) starts.push({ name: m[2] ?? m[3] ?? m[4], at: m.index, exported: !!m[1] });
  return starts.map((s, i) => ({ name: s.name, exported: s.exported, body: source.slice(s.at, starts[i + 1]?.at ?? source.length) }));
}

/**
 * Names of the exported async actions in a file that are not guarded. A function
 * counts as guarded when it calls the guard itself, or calls a function in the same
 * file that does (for example a shared helper such as boardRpc).
 */
function unguardedActions(source: string): string[] {
  const fns = functionsIn(source);
  const guarded = new Set(fns.filter((f) => GUARD.test(f.body)).map((f) => f.name));
  for (let changed = true; changed; ) {
    changed = false;
    for (const f of fns) {
      if (guarded.has(f.name)) continue;
      if ([...guarded].some((g) => new RegExp(`\\b${g}\\(`).test(f.body.slice(f.body.indexOf("{"))))) {
        guarded.add(f.name);
        changed = true;
      }
    }
  }
  return fns.filter((f) => f.exported && /^export (async function|const)/.test(f.body) && !guarded.has(f.name)).map((f) => f.name);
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

  it("every exported action calls the write guard or sits in an exempt file", () => {
    const unguarded: string[] = [];
    for (const f of serverFiles) {
      if (EXEMPT_FILES[f]) continue;
      for (const name of unguardedActions(readFileSync(join(ROOT, f), "utf8"))) {
        if (!READS[`${f}: ${name}`]) unguarded.push(`${f}: ${name}`);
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
