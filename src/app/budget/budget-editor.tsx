"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { addExpenseCategory, saveBudgetLine } from "./actions";

export interface EditorRow {
  id: string;
  name: string;
  /** Whole-dollar budget for the year; null when the category has none. */
  budget: number | null;
  /** What was spent in the period shown, in cents; null when the viewer can't see actuals. */
  spentCents: number | null;
  /** Insurance only: the premiums in force, in whole dollars. */
  premium: number | null;
}

type Status = "saving" | "saved" | "error";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const digitsOf = (s: string) => s.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
const show = (digits: string) => (digits === "" ? "" : `$${Number(digits).toLocaleString("en-US")}`);

const COLS = "sm:grid sm:grid-cols-[minmax(0,1fr)_8rem_7rem] sm:items-center sm:gap-x-4";
// The page-wide focus ring is replaced here by the field's own navy outline (inline, so it beats that global rule).
const NO_RING = { outline: "none" } as const;
// Bottom border only; a full 1px outline on hover and focus (navy when focused).
const input =
  "figures min-h-[44px] w-28 border border-transparent border-b-line-strong bg-transparent px-2 py-1 text-right text-[16px] font-medium text-ink placeholder:font-normal placeholder:text-mute-soft hover:border-line-strong focus:border-ink focus:outline-none focus-visible:outline-none disabled:opacity-50 sm:min-h-0 sm:w-full sm:text-[13px]";

/**
 * Every category with one number for the year. A field saves when you leave it or press Enter, the total row follows
 * what has saved, and a category with no budget is simply an empty field. Writes go through the same board-only
 * set_budget_line path as before; clearing a field stores 0, which the Budget vs. spent card reads as no budget.
 */
export function BudgetEditor({
  rows,
  canEdit,
  canAddCategory,
  associationId,
  fiscalYearId,
  fundId,
  share,
  spentLabel,
}: {
  rows: EditorRow[];
  canEdit: boolean;
  canAddCategory: boolean;
  associationId: string;
  fiscalYearId: string;
  fundId: string;
  /** Share of the annual budget the spending period covers: 1 for the year. A bigger spend than that share is "over". */
  share: number;
  spentLabel: string;
}) {
  const seesActuals = rows.some((r) => r.spentCents !== null);
  // What is saved, by category; the page's own figure until a field saves.
  const [saved, setSaved] = useState<Record<string, number | null>>({});
  const [added, setAdded] = useState<EditorRow[]>([]);
  const [status, setStatus] = useState<Record<string, { s: Status; digits: string }>>({});
  const [announce, setAnnounce] = useState("");
  const timers = useRef<Record<string, number>>({});
  const [drafting, setDrafting] = useState(false);

  useEffect(() => {
    const t = timers.current;
    return () => Object.values(t).forEach((id) => window.clearTimeout(id));
  }, []);

  const all = [...rows, ...added.filter((a) => !rows.some((r) => r.id === a.id))];
  const budgetOf = (r: EditorRow) => (r.id in saved ? saved[r.id] : r.budget);
  const totalBudget = all.reduce((n, r) => n + (budgetOf(r) ?? 0), 0);
  // The sum of the figures shown on the rows, so the total always adds up on the page.
  const totalSpent = all.reduce((n, r) => n + Math.round((r.spentCents ?? 0) / 100), 0);

  const save = async (id: string, digits: string) => {
    setStatus((m) => ({ ...m, [id]: { s: "saving", digits } }));
    const fd = new FormData();
    fd.set("association_id", associationId);
    fd.set("fiscal_year_id", fiscalYearId);
    fd.set("account_id", id);
    fd.set("fund_id", fundId);
    fd.set("amount", digits === "" ? "0" : digits);
    let res: Awaited<ReturnType<typeof saveBudgetLine>> | null = null;
    try {
      res = await saveBudgetLine(null, fd);
    } catch {
      res = { error: "network" };
    }
    if (res?.error) {
      setStatus((m) => ({ ...m, [id]: { s: "error", digits } }));
      return;
    }
    setSaved((m) => ({ ...m, [id]: digits === "" || Number(digits) === 0 ? null : Number(digits) }));
    setStatus((m) => ({ ...m, [id]: { s: "saved", digits } }));
    setAnnounce("");
    window.setTimeout(() => setAnnounce("Saved"), 30);
    window.clearTimeout(timers.current[id]);
    timers.current[id] = window.setTimeout(() => setStatus((m) => (m[id]?.s === "saved" ? Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)) : m)), 2000);
  };

  return (
    <div className="text-[13px]">
      {all.length === 0 && !drafting ? <p className="text-mute">No spending categories on file.</p> : null}

      <div className={`hidden pb-2 text-[12px] text-mute ${COLS} border-b border-line`}>
        <span>Category</span>
        <span className="text-right">Budget for the year</span>
        {seesActuals ? <span className="text-right">{spentLabel}</span> : <span />}
      </div>

      <ul className="divide-y divide-line">
        {all.map((r) => (
          <Row
            key={r.id}
            row={r}
            budget={budgetOf(r)}
            st={status[r.id]}
            canEdit={canEdit}
            share={share}
            onSave={save}
          />
        ))}
        {drafting ? (
          <DraftRow
            associationId={associationId}
            onCancel={() => setDrafting(false)}
            onCreated={(row) => {
              setAdded((a) => [...a, row]);
              setDrafting(false);
              setAnnounce("Category added");
            }}
          />
        ) : null}
      </ul>

      {all.length > 0 ? (
        <div className={`border-t-[1.5px] border-ink py-2.5 font-semibold text-ink ${COLS} flex items-baseline justify-between gap-3`}>
          <span>Total</span>
          <span className="figures sm:px-2 sm:text-right">{usd(totalBudget)}</span>
          {seesActuals ? <span className="figures sm:text-right">{usd(totalSpent)}</span> : <span />}
        </div>
      ) : null}

      {canAddCategory && !drafting ? (
        <button
          type="button"
          onClick={() => setDrafting(true)}
          className="mt-2 inline-flex min-h-[44px] items-center text-[13px] font-medium text-ink underline-offset-2 hover:underline sm:min-h-0"
        >
          + Add a category
        </button>
      ) : null}

      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}

function Row({
  row,
  budget,
  st,
  canEdit,
  share,
  onSave,
}: {
  row: EditorRow;
  budget: number | null;
  st: { s: Status; digits: string } | undefined;
  canEdit: boolean;
  share: number;
  onSave: (id: string, digits: string) => Promise<void>;
}) {
  const lastSaved = budget !== null ? String(Math.round(budget)) : "";
  const [value, setValue] = useState(lastSaved);
  const commit = (v: string) => {
    if (v !== lastSaved) void onSave(row.id, v);
  };
  const spent = row.spentCents === null ? null : row.spentCents / 100;
  const over = spent !== null && budget !== null && spent > budget * share;
  const useIt = row.premium !== null && Math.round(budget ?? 0) !== Math.round(row.premium);

  return (
    <li className={`py-2 ${COLS}`}>
      <div className="min-w-0">
        <span className="block text-ink">{row.name}</span>
        {row.premium !== null ? (
          <span className="mt-0.5 block text-[12px] text-mute sm:text-[11px]">
            <Link href="/insurance" className="underline-offset-2 hover:underline">
              Current premiums {usd(row.premium)}
            </Link>
            {canEdit && useIt ? (
              <>
                {" · "}
                <button
                  type="button"
                  className="font-medium text-ink underline underline-offset-2 hover:no-underline"
                  onClick={() => {
                    const d = String(Math.round(row.premium!));
                    setValue(d);
                    void onSave(row.id, d);
                  }}
                >
                  Use {usd(row.premium)}
                </button>
              </>
            ) : null}
          </span>
        ) : null}
      </div>
      <div className="mt-1 flex items-start justify-between gap-3 sm:mt-0 sm:contents">
        <div className="sm:text-right">
          {canEdit ? (
            <>
              <div className="relative inline-block sm:block">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={`Budget for the year, ${row.name}`}
                  value={show(value)}
                  placeholder="None"
                  onChange={(e) => setValue(digitsOf(e.target.value))}
                  onBlur={() => commit(value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commit(value);
                    }
                  }}
                  className={input}
                  style={NO_RING}
                />
                {st?.s === "saved" ? (
                  <Check size={14} strokeWidth={2.4} aria-hidden="true" className="absolute -left-5 top-1/2 -translate-y-1/2 text-good-text" />
                ) : null}
              </div>
              {st?.s === "error" ? (
                <p className="mt-1 text-[12px] text-bad-text sm:text-[11px]">
                  Couldn&rsquo;t save ·{" "}
                  <button type="button" className="underline underline-offset-2" onClick={() => void onSave(row.id, st.digits)}>
                    Retry
                  </button>
                </p>
              ) : null}
            </>
          ) : (
            <span className="figures px-2 text-ink">{budget !== null ? usd(budget) : <span className="text-mute-soft">None</span>}</span>
          )}
        </div>
        {spent !== null ? (
          <span className={`figures pt-1 sm:pt-0 sm:text-right ${over ? "text-bad-text" : "text-mute"}`}>{usd(Math.round(spent))}</span>
        ) : (
          <span />
        )}
      </div>
    </li>
  );
}

function DraftRow({ associationId, onCancel, onCreated }: { associationId: string; onCancel: () => void; onCreated: (row: EditorRow) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);

  const create = async () => {
    const trimmed = name.trim();
    if (done.current || busy) return;
    if (!trimmed) {
      onCancel();
      return;
    }
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("association_id", associationId);
    fd.set("name", trimmed);
    const res = await addExpenseCategory(null, fd);
    setBusy(false);
    if (res?.error) {
      setError(res.error);
      return;
    }
    done.current = true;
    if (res && "id" in res && res.id) onCreated({ id: res.id, name: trimmed, budget: null, spentCents: 0, premium: null });
    else onCancel();
  };

  return (
    <li className={`py-2 ${COLS}`}>
      <div className="min-w-0">
        <input
          autoFocus
          type="text"
          value={name}
          disabled={busy}
          aria-label="New category name"
          placeholder="Category name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void create()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void create();
            }
            if (e.key === "Escape") {
              done.current = true;
              onCancel();
            }
          }}
          style={NO_RING}
          className="min-h-[44px] w-full border border-transparent border-b-line-strong bg-transparent px-1 py-1 text-[16px] text-ink placeholder:text-mute-soft hover:border-line-strong focus:border-ink focus:outline-none focus-visible:outline-none sm:min-h-0 sm:text-[13px]"
        />
        {error ? <p className="mt-1 text-[12px] text-bad-text sm:text-[11px]">{error}</p> : null}
      </div>
      <div className="mt-1 sm:mt-0 sm:contents">
        <div className="sm:text-right">
          <input disabled aria-label="Budget for the year, new category" placeholder="None" className={input} style={NO_RING} />
        </div>
        <span />
      </div>
    </li>
  );
}
