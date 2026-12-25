/** Unit labels for the Building wizard. Pure. */

/** A sanity limit on one save, not a plan limit. */
export const MAX_SETUP_UNITS = 200;
export const MAX_LABEL = 40;

/** "Unit 1" to "Unit N", keeping whatever the person already typed. */
export function resizeLabels(current: string[], count: number): string[] {
  const n = Math.max(0, Math.min(MAX_SETUP_UNITS, Math.floor(count) || 0));
  return Array.from({ length: n }, (_, i) => current[i] ?? `Unit ${i + 1}`);
}

/** What two labels are compared by: "Unit 2", "unit 2", "#2" and "2" are the same unit. */
export function unitKey(label: string): string {
  const s = label.trim().toLowerCase().replace(/\s+/g, " ");
  return s.replace(/^(?:(?:unit|apt|apartment)\b\.?\s*#?|#)\s*/, "") || s;
}

/** The first problem with a list of labels, in plain words, or null. */
export function labelProblem(labels: string[]): string | null {
  if (labels.length === 0) return "Enter how many units the building has.";
  if (labels.length > MAX_SETUP_UNITS) return `Add up to ${MAX_SETUP_UNITS} units at a time.`;
  const seen = new Map<string, string>();
  for (const raw of labels) {
    const label = raw.trim();
    if (!label) return "Every unit needs a name.";
    if (label.length > MAX_LABEL) return `Keep unit names under ${MAX_LABEL} characters.`;
    const other = seen.get(unitKey(label));
    if (other !== undefined) return other === label ? `"${label}" is listed twice.` : `"${other}" and "${label}" look like the same unit.`;
    seen.set(unitKey(label), label);
  }
  return null;
}

/**
 * For a spreadsheet of units: gives each name the label of the unit it is ("2" becomes the building's "Unit 2"), or its
 * first spelling in the file. An exact name always wins, and a name that could be two units is left as it is.
 */
export function sameUnitLabels(existing: string[]): (label: string) => string {
  const lower = (s: string) => s.trim().toLowerCase();
  const exact = new Set(existing.map(lower));
  const byKey = new Map<string, string[]>();
  for (const l of existing) byKey.set(unitKey(l), [...(byKey.get(unitKey(l)) ?? []), l]);
  return (label) => {
    if (exact.has(lower(label))) return label;
    const twins = byKey.get(unitKey(label));
    if (!twins) byKey.set(unitKey(label), [label]);
    return twins?.length === 1 ? twins[0] : label;
  };
}
