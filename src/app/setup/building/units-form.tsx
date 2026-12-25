"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { wizardButton, wizardError, wizardInput, wizardLabel, wizardLink } from "@/components/setup/wizard";
import { labelProblem, MAX_SETUP_UNITS, resizeLabels } from "@/lib/setup/units";
import { saveUnits } from "./actions";

/** Screen 2: how many units, then the names, already filled in. */
export function UnitsForm({ existing }: { existing: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(saveUnits, null);
  const [count, setCount] = useState(existing.length ? String(existing.length) : "");
  const [labels, setLabels] = useState(existing.map((u) => u.label));
  const [problem, setProblem] = useState<string | null>(null);

  const changeCount = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 3);
    setCount(digits);
    setProblem(null);
    // Units already saved stay in the list; removing one is done on Building & Owners.
    setLabels((now) => resizeLabels(now, Math.max(existing.length, Number(digits))));
  };
  const shown = problem ?? state?.error ?? null;

  return (
    <form
      action={action}
      onSubmit={(e) => {
        const p =
          Number(count) > MAX_SETUP_UNITS
            ? `Add up to ${MAX_SETUP_UNITS} units at a time.`
            : Number(count) < existing.length
              ? `You already have ${existing.length} units. To remove one, use Building & Owners.`
              : labelProblem(labels);
        setProblem(p);
        if (p) e.preventDefault();
      }}
      className="space-y-5"
    >
      <div>
        <label htmlFor="unit_count" className={wizardLabel}>Number of units</label>
        <input
          id="unit_count"
          value={count}
          onChange={(e) => changeCount(e.target.value)}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          className={`${wizardInput} max-w-[7rem]`}
        />
      </div>
      {labels.length > 0 ? (
        <fieldset>
          <legend className={wizardLabel}>Unit names</legend>
          <p className="mt-0.5 text-[13px] text-mute">Change any that don&rsquo;t match what owners call them.</p>
          <div className="mt-2 grid max-h-[22rem] grid-cols-2 gap-x-3 gap-y-1 overflow-y-auto p-1 sm:grid-cols-3">
            {labels.map((label, i) => (
              <div key={i}>
                <input type="hidden" name="unit_id" value={existing[i]?.id ?? ""} />
                <input
                  name="label"
                  aria-label={`Name of unit ${i + 1}`}
                  value={label}
                  maxLength={40}
                  onChange={(e) => {
                    setProblem(null);
                    setLabels((now) => now.map((l, j) => (j === i ? e.target.value : l)));
                  }}
                  className={wizardInput}
                />
              </div>
            ))}
          </div>
        </fieldset>
      ) : null}
      {shown ? <p role="alert" className={wizardError}>{shown}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>
        {pending ? "Saving…" : "Finish"}
      </button>
      {existing.length === 0 ? (
        <p className="text-center">
          <Link href="/building/import" className={wizardLink}>I have a spreadsheet</Link>
        </p>
      ) : null}
    </form>
  );
}
