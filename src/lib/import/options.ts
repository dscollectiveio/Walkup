/**
 * Import options: what the person tells Walkup about the books (import-spec 6).
 * Pure. The options live in import_batches.options and are validated again in
 * SQL; the zod schemas here keep a forged server-action call from storing
 * anything but the keys the database reads.
 */

import { z } from "zod";
import { normalizeKey } from "./normalize";
import type { ImportKind } from "./kinds";

const guid = z.guid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const mapKey = z.string().min(1).max(200);
const idMap = z.record(mapKey, guid.nullable()).refine((m) => Object.keys(m).length <= 200, "too many entries");

const transactions = z.object({
  cash_account_id: guid.nullable(),
  default_fund_id: guid.nullable(),
  mapping_confirmed: z.boolean(),
  account_map: idMap,
  fund_map: idMap,
  payee_map: idMap,
  plan_map: z.record(mapKey, z.enum(["skip", "later"]).nullable()).refine((m) => Object.keys(m).length <= 200, "too many entries"),
}).partial().strict();

const opening = z.object({
  as_of: isoDate.nullable(),
  income_account_id: guid.nullable(),
  ar_account_id: guid.nullable(),
  fund_id: guid.nullable(),
}).partial().strict();

const unitsOwners = z.object({
  effective_from: isoDate.nullable(),
  replace_owners: z.boolean(),
  dues_frequency: z.enum(["monthly", "quarterly", "annual"]),
  dues_starts_on: isoDate.nullable(),
  skip_percentages: z.boolean(),
  amendment_reason: z.string().max(200),
}).partial().strict();

const none = z.object({}).strict();

export function optionsPatchSchema(kind: ImportKind) {
  switch (kind) {
    case "transactions": return transactions;
    case "opening_accounts":
    case "opening_units": return opening;
    case "units_owners": return unitsOwners;
    default: return none;
  }
}

export type Options = Record<string, unknown>;

const MAP_KEYS = new Set(["account_map", "fund_map", "payee_map", "plan_map"]);

/** Merge a validated patch into stored options: a null value or empty string removes a key; the maps merge by entry. */
export function mergeOptions(current: Options, patch: Options): Options {
  const out: Options = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (MAP_KEYS.has(key) && value && typeof value === "object") {
      const merged: Record<string, unknown> = { ...((current[key] as Record<string, unknown> | undefined) ?? {}) };
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v === null || v === "") delete merged[k];
        else merged[k] = v;
      }
      out[key] = merged;
    } else if (value === null || value === "" || value === undefined) {
      delete out[key];
    } else {
      out[key] = value;
    }
  }
  return out;
}

export interface AccountLite {
  id: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "expense";
  is_cash_account: boolean;
  is_active: boolean;
}

/** An account a category can be mapped to: never a cash account, never a receivable. */
export function isMappableAccount(a: AccountLite): boolean {
  return a.is_active && !a.is_cash_account && a.code !== "1200" && a.code !== "1250";
}

/** What is known about a category in the file: its text, and which way its money went. */
export interface CategoryLite {
  sample: string;
  totalIn?: string;
  totalOut?: string;
}

/** Everyday words for the accounts every building starts with. Only wordings with one sensible answer. */
const ALSO_CALLED: [RegExp, string][] = [
  [/^((hoa|condo|monthly|owner|owners|unit|regular|association) )*(dues|assessments?|fees from owners)( income| received| collected| payments?)?$/, "regular assessments"],
  [/^(electric|electricity|natural gas|gas|water|sewer|water (and |& )?sewer|gas (and |& )?electric)( bills?| service| expenses?)?$/, "utilities"],
  [/^(property|building|liability|hoa|condo|master) insurance( premiums?)?$|^insurance premiums?$/, "insurance"],
  [/^(cleaning|cleaner|cleaners|cleaning service)$/, "janitorial"],
  [/^(lawn care|lawn|gardening|snow plowing|snow)$/, "landscaping / snow removal"],
  [/^(legal|accounting|attorney|accountant|cpa|legal (and |& )?accounting)( fees?)?$/, "professional fees"],
  [/^(bank (service )?charges?|service charges?)$/, "bank & merchant fees"],
];

const FILLER = new Set(["expense", "income", "cost", "payment", "fee", "and", "the", "of", "hoa", "condo", "association"]);
/** Words that could mean several things on their own, so they never decide a match. */
const VAGUE = new Set(["tax", "other", "misc", "miscellaneous", "general", "capital", "building", "state", "area", "common", "minor", "off", "written", "operating", "reserve", "fund", "assessment"]);

function words(text: string): string[] {
  return [
    ...new Set(
      normalizeKey(text)
        .replace(/[^a-z0-9]+/g, " ")
        .split(" ")
        .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
        .filter((w) => w && !FILLER.has(w)),
    ),
  ];
}

const moved = (text: string | undefined) => Number(text ?? 0) > 0;

/** Money in cannot go to an expense account, or money out to income: the database refuses those rows. */
function fits(c: CategoryLite, a: AccountLite): boolean {
  if (a.type === "expense" && moved(c.totalIn) && !moved(c.totalOut)) return false;
  if (a.type === "income" && moved(c.totalOut) && !moved(c.totalIn)) return false;
  return true;
}

/**
 * Categories with one obvious account: the same name or code, an everyday name
 * for it ("HOA dues"), or a shorter form of exactly one account's name
 * ("Repairs"). Anything with two possible answers is left for the person.
 */
export function autoMatchAccounts(categories: (string | CategoryLite)[], accounts: AccountLite[]): Record<string, string> {
  const usable = accounts.filter(isMappableAccount);
  const byKey = new Map<string, AccountLite>();
  for (const a of usable) {
    byKey.set(normalizeKey(a.code), a);
    if (!byKey.has(normalizeKey(a.name))) byKey.set(normalizeKey(a.name), a);
  }
  const out: Record<string, string> = {};
  for (const raw of categories) {
    const c: CategoryLite = typeof raw === "string" ? { sample: raw } : raw;
    const key = normalizeKey(c.sample);
    if (!key) continue;
    const exact = byKey.get(key);
    if (exact) {
      if (fits(c, exact)) out[key] = exact.id;
      continue;
    }
    const known = ALSO_CALLED.find(([re]) => re.test(key));
    const hit = known ? byKey.get(known[1]) : shorterForm(c, key, usable);
    if (hit && fits(c, hit)) out[key] = hit.id;
  }
  return out;
}

function shorterForm(c: CategoryLite, key: string, accounts: AccountLite[]): AccountLite | undefined {
  const mine = words(key);
  if (mine.length === 0 || mine.every((w) => VAGUE.has(w))) return undefined;
  const near = accounts
    .filter((a) => (a.type === "income" || a.type === "expense") && fits(c, a))
    .map((a) => ({ a, theirs: words(a.name) }))
    .filter(({ theirs }) => mine.every((w) => theirs.includes(w)))
    .map(({ a, theirs }) => ({ a, extra: theirs.length - mine.length }))
    .sort((x, y) => x.extra - y.extra);
  return near.length > 0 && (near.length === 1 || near[0].extra < near[1].extra) ? near[0].a : undefined;
}

/**
 * Categories that would count the same money twice: moves between the
 * building's own accounts, and what owners owe. Left out to start with, and
 * the person can change that.
 */
export function leftOutCategories(categories: (string | CategoryLite)[]): string[] {
  return categories
    .map((c) => normalizeKey(typeof c === "string" ? c : c.sample))
    .filter((k) => (/^((internal|bank|account|online|fund|reserve) )?transfers?\b/.test(k) && !/\bfees?\b/.test(k)) || /\breceivables?\b/.test(k));
}

export interface BooksLite {
  accounts: AccountLite[];
  funds: { id: string; name: string; kind: string }[];
}

/**
 * Starting options for a new batch: the things that have one obvious answer
 * (the only cash account, the only fund, a receivable account called 1200, the
 * day before the books begin) and the obvious category matches. Never the tax
 * answer for a category. Everything set here is shown and can be changed.
 */
export function initialOptions(
  kind: ImportKind,
  books: BooksLite,
  distinct: {
    categories?: (string | CategoryLite)[];
    funds?: string[];
    asOf?: string | null;
    /** The connected banks' accounts in the books, with the fund each one posts to. */
    feeds?: { cash_account_id: string; fund_id: string }[];
  } = {},
): Options {
  const opts: Options = {};
  if (kind === "transactions") {
    const cash = books.accounts.filter((a) => a.is_cash_account && a.is_active);
    const only = (ids: string[]) => (new Set(ids).size === 1 ? ids[0] : undefined);
    // Several accounts, but one of them is the building's only connected bank: that is the one.
    const account = only(cash.map((a) => a.id)) ?? only((distinct.feeds ?? []).map((f) => f.cash_account_id).filter((id) => cash.some((a) => a.id === id)));
    if (account) opts.cash_account_id = account;
    const fund = only(books.funds.map((f) => f.id)) ?? only((distinct.feeds ?? []).filter((f) => f.cash_account_id === account).map((f) => f.fund_id));
    if (fund) opts.default_fund_id = fund;
    const skip = leftOutCategories(distinct.categories ?? []);
    if (skip.length) opts.plan_map = Object.fromEntries(skip.map((k) => [k, "skip"]));
    const accountMap = autoMatchAccounts(distinct.categories ?? [], books.accounts);
    for (const k of skip) delete accountMap[k];
    if (Object.keys(accountMap).length) opts.account_map = accountMap;
    const fundMap: Record<string, string> = {};
    for (const raw of distinct.funds ?? []) {
      const hit = books.funds.find((f) => normalizeKey(f.name) === normalizeKey(raw));
      if (hit) fundMap[normalizeKey(raw)] = hit.id;
    }
    if (Object.keys(fundMap).length) opts.fund_map = fundMap;
  } else if (kind === "opening_units" || kind === "opening_accounts") {
    if (distinct.asOf) opts.as_of = distinct.asOf;
    if (kind === "opening_accounts") return opts;
    const ar = books.accounts.find((a) => a.code === "1200" && a.is_active);
    if (ar) opts.ar_account_id = ar.id;
    const operating = books.funds.find((f) => f.kind === "operating") ?? (books.funds.length === 1 ? books.funds[0] : undefined);
    if (operating) opts.fund_id = operating.id;
  }
  return opts;
}

/** The latest day an opening balance can carry: the day before the books begin, or before their first entry if that is earlier. */
export function dayBeforeBooks(booksStart: string | null, firstEntry: string | null): string | null {
  const first = [booksStart, firstEntry].filter((d): d is string => /^\d{4}-\d{2}-\d{2}$/.test(d ?? "")).sort()[0];
  if (!first) return null;
  const [y, m, d] = first.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Distinct normalised values of one staged field, with counts, for the category and fund tables. */
export function distinctValues(rows: { mapped: Record<string, string> }[], field: string): { key: string; sample: string; count: number }[] {
  const seen = new Map<string, { key: string; sample: string; count: number }>();
  for (const r of rows) {
    const v = r.mapped[field];
    if (!v) continue;
    const key = normalizeKey(v);
    const hit = seen.get(key);
    if (hit) hit.count += 1;
    else seen.set(key, { key, sample: v, count: 1 });
  }
  return [...seen.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
