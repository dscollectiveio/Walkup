"use client";

import { useActionState, useState } from "react";
import { AddressField, type AddressValue } from "@/components/auth/address-field";
import { wizardButton, wizardError, wizardInput, wizardLabel } from "@/components/setup/wizard";

type Action = (prev: { error: string } | null, formData: FormData) => Promise<{ error: string } | null>;

/** Screen 1 of the Building wizard. Asks for the person's name only while Walkup doesn't have it. */
export function BuildingAddressForm({ action: save, askName, address }: { action: Action; askName: boolean; address?: Partial<AddressValue> }) {
  const [state, action, pending] = useActionState(save, null);
  const [name, setName] = useState("");

  return (
    <form action={action} className="space-y-5">
      <AddressField defaultValue={address} />
      {askName ? (
        <div>
          <label htmlFor="full_name" className={wizardLabel}>Your name</label>
          <input
            id="full_name"
            name="full_name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            required
            className={wizardInput}
          />
        </div>
      ) : null}
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>
        {pending ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
