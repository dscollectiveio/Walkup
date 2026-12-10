"use client";

import { btnSecondary } from "@/components/repairs/styles";

/** Opens the full-budget card at the bottom of the page and scrolls to it, instead of a separate editor. */
export function EditBudgetButton() {
  const open = () => {
    const card = document.getElementById("edit-budget") as HTMLDetailsElement | null;
    if (!card) return;
    card.open = true;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => card.querySelector<HTMLInputElement>("input:not([disabled])")?.focus({ preventScroll: true }), 350);
  };
  return (
    <button type="button" onClick={open} className={btnSecondary}>
      Edit budget
    </button>
  );
}
