"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveEmergencyContact } from "@/app/repairs/emergency-info/actions";
import { addUpkeepTemplates } from "@/app/repairs/upkeep-actions";
import { PhoneInput } from "@/components/phone-input";
import { wizardButton, wizardError, wizardInput, wizardLabel } from "@/components/setup/wizard";
import { cadenceWords, UPKEEP_TEMPLATES } from "@/lib/upkeep/schedule";

export function JobsForm({ existing }: { existing: string[] }) {
  const router = useRouter();
  const have = new Set(existing.map((n) => n.toLowerCase()));
  const offered = UPKEEP_TEMPLATES.filter((t) => !have.has(t.name.toLowerCase()));
  // Ticked for a first visit only: a board that already chose its jobs isn't handed the rest again.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(existing.length === 0 ? offered.filter((t) => t.defaultChecked).map((t) => t.name) : []));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const chosen = offered.filter((t) => picked.has(t.name)).map((t) => t.name);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (chosen.length === 0 && existing.length === 0) {
      setError("Tick at least one job, or skip this for now.");
      return;
    }
    setError(null);
    start(async () => {
      if (chosen.length > 0) {
        const r = await addUpkeepTemplates(chosen);
        if ("error" in r) return setError(r.error);
      }
      router.push("/setup/maintenance?step=contact");
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {existing.length > 0 ? <p className="text-[14px] text-ink">{existing.length === 1 ? "1 job is" : `${existing.length} jobs are`} already on the calendar.</p> : null}
      <fieldset>
        <legend className="sr-only">Upkeep jobs</legend>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {offered.map((t) => (
            <li key={t.name}>
              <label className="flex min-h-[52px] cursor-pointer items-center gap-3 px-3.5 py-2.5">
                <input
                  type="checkbox"
                  checked={picked.has(t.name)}
                  onChange={(e) => {
                    const next = new Set(picked);
                    if (e.target.checked) next.add(t.name);
                    else next.delete(t.name);
                    setPicked(next);
                  }}
                  className="h-5 w-5 shrink-0 accent-[var(--color-ink)]"
                />
                <span>
                  <span className="block text-[14px] font-medium text-ink">{t.name}</span>
                  <span className="block text-[13px] text-mute">{cadenceWords(t.interval_months, t.due_month)}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      {error ? <p role="alert" className={wizardError}>{error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>
        {pending ? "Saving…" : chosen.length > 0 ? `Add ${chosen.length} ${chosen.length === 1 ? "job" : "jobs"}` : "Continue"}
      </button>
    </form>
  );
}

export function ContactForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const r = await saveEmergencyContact({
        id: null,
        name: String(form.get("name") ?? ""),
        phone: String(form.get("phone") ?? ""),
        label: null,
        show_to_owners: true,
      });
      if ("error" in r) return setError(r.error);
      router.push("/setup/maintenance?step=done");
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <label htmlFor="name" className={wizardLabel}>Name</label>
        <input id="name" name="name" required maxLength={120} autoComplete="off" placeholder="Damen Plumbing" className={wizardInput} />
      </div>
      <div>
        <label htmlFor="phone" className={wizardLabel}>Phone</label>
        <PhoneInput id="phone" name="phone" className={wizardInput} />
      </div>
      {error ? <p role="alert" className={wizardError}>{error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>{pending ? "Saving…" : "Finish"}</button>
    </form>
  );
}
