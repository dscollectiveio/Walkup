"use client";

import { useEffect } from "react";
import { Card } from "@/components/ui";
import { btnPrimary } from "@/components/repairs/styles";
import { holdTabBuilding } from "@/lib/tab-building";

/** Keeps the building this tab was opened for. `undefined` means the page couldn't tell, so nothing changes. */
export function TabBuilding({ id }: { id: string | null | undefined }) {
  useEffect(() => {
    if (id !== undefined) holdTabBuilding(id);
  }, [id]);
  return null;
}

/** Shown instead of the page when a save was meant for a building the person has since switched away from. */
export function SwitchedBuilding() {
  return (
    <div role="alert" className="mx-auto max-w-xl py-10">
      <Card navy title="You switched buildings">
        <p className="text-[14px] text-ink">Nothing was saved, because this page may have been open for a different building. Reload it to continue.</p>
        <button type="button" onClick={() => window.location.reload()} className={`${btnPrimary} mt-4`}>
          Reload this page
        </button>
      </Card>
    </div>
  );
}
