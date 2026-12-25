"use client";

import { useActionState } from "react";
import { AddressField } from "@/components/auth/address-field";
import { OpenBuilding } from "@/components/building-switcher";
import { wizardButton, wizardError } from "@/components/setup/wizard";
import { createAnotherBuilding } from "./actions";

export function AnotherBuildingForm() {
  const [state, action, pending] = useActionState(createAnotherBuilding, null);
  if (state && "id" in state) return <OpenBuilding id={state.id} setup />;
  return (
    <form action={action} className="space-y-5">
      <AddressField />
      {state?.error ? <p role="alert" className={wizardError}>{state.error}</p> : null}
      <button type="submit" disabled={pending} className={wizardButton}>
        {pending ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
