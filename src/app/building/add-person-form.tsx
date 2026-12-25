"use client";

import { keepForm } from "@/lib/keep-form";
import { useActionState, useState } from "react";
import { AddressInput } from "@/components/address-input";
import { addPerson } from "./actions";
import { PhoneInput } from "@/components/phone-input";
import { todayIso } from "@/lib/dates";
import { ROLE_OPTIONS } from "./person-row";
import { btnPrimary } from "@/components/repairs/styles";

const input = "mt-1 w-full rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] text-ink sm:text-[13px]";
const label = "block text-[12px] font-medium text-ink";
const optional = <span className="ml-1 font-normal text-mute-soft">optional</span>;

/**
 * Adds a person: their details and their role in the HOA (board admins). Opened
 * from a unit (they become an owner of it) or from Others on file.
 */
export function AddPersonForm({
  fixedUnit,
  canEditRoles,
  onClose,
}: {
  /** Adds the person to this unit. A date is asked only when the unit had an earlier owner. */
  fixedUnit?: { id: string; label: string; changedHands: boolean };
  canEditRoles: boolean;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(addPerson, null);
  const [dated, setDated] = useState(fixedUnit?.changedHands ?? false);

  // Close only on a *new* successful submission: compare during render (see add-unit-form.tsx).
  const [prevState, setPrevState] = useState(state);
  if (state !== prevState) {
    setPrevState(state);
    if (state && "ok" in state && state.ok) onClose();
  }

  return (
    <form onSubmit={keepForm(action)} className="space-y-4 rounded-xl border border-line bg-paper p-5">
      <h4 className="text-[13px] font-bold text-ink">Add a person</h4>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="ap-name" className={label}>
            Full name
          </label>
          <input id="ap-name" name="full_name" required className={input} />
        </div>
        <div>
          <label htmlFor="ap-email" className={label}>
            Email{optional}
          </label>
          <input id="ap-email" name="email" type="email" className={input} />
        </div>
        <div>
          <label htmlFor="ap-phone" className={label}>
            Phone{optional}
          </label>
          <PhoneInput id="ap-phone" name="phone" className={input} />
        </div>
        <div>
          <label htmlFor="ap-addr" className={label}>
            Mailing address{optional}
          </label>
          <AddressInput id="ap-addr" name="mailing_address" className={input} />
        </div>
      </div>

      {canEditRoles ? (
        <div>
          <input type="hidden" name="roles_submitted" value="1" />
          <span className={label}>Role in the HOA</span>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
            {ROLE_OPTIONS.map((r) => (
              <label key={r.value} className="flex items-center gap-1.5 text-[12px] text-ink max-sm:min-h-[44px]">
                <input type="checkbox" name="roles" value={r.value} defaultChecked={r.value === "owner"} className="rounded border-line-strong" />
                {r.label}
                <span className="text-mute-soft">({r.hint})</span>
              </label>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-[12px] text-mute">A board admin can give them a role once they are added.</p>
      )}

      {fixedUnit ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="unit_id" value={fixedUnit.id} />
          {dated ? (
            <div>
              <label htmlFor="ap-since" className={label}>
                Became an owner of {fixedUnit.label} on
              </label>
              <input id="ap-since" name="effective_from" type="date" defaultValue={todayIso()} className={input} />
            </div>
          ) : (
            <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-mute">
              Saved as &ldquo;Owner before Walkup&rdquo;.
              <button type="button" onClick={() => setDated(true)} className="text-ink underline underline-offset-2 max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center">
                Add a date
              </button>
            </p>
          )}
        </div>
      ) : null}

      {state && "error" in state && state.error ? (
        <p className="border-l-[3px] border-bad bg-bad-tint px-3 py-2 text-[13px] text-bad-text">{state.error}</p>
      ) : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className={btnPrimary}
        >
          {pending ? "Saving…" : "Add them"}
        </button>
        <button type="button" onClick={onClose} className="rounded-md border border-line-strong px-4 py-2 max-sm:min-h-[44px] text-[13px] text-ink hover:bg-fill">
          Cancel
        </button>
      </div>
    </form>
  );
}
