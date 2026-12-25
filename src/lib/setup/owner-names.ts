/** The "Add owner names" step: one box per unit without an owner. Pure. */
export interface NamedUnit {
  unitId: string;
  name: string;
  /** Someone on file the name belongs to; null means a new person. */
  personId: string | null;
}

export const MAX_OWNER_NAME = 120;

const nameKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Pairs each filled box with a person. A name is someone on file only when exactly one person has it; two people with the
 * same name are never guessed between. The same new name in two boxes is one person who owns two units.
 */
export function readOwnerNames(
  rows: { unitId: string; name: string }[],
  people: { id: string; full_name: string }[],
  /** The person signed in: their own name always means them. */
  me: string | null = null,
): { named: NamedUnit[] } | { error: string } {
  const named: NamedUnit[] = [];
  for (const r of rows) {
    const name = r.name.trim().replace(/\s+/g, " ");
    if (!name) continue;
    if (name.length > MAX_OWNER_NAME) return { error: `Keep names under ${MAX_OWNER_NAME} characters.` };
    if (name.includes("@")) return { error: "Enter a name here, not an email. You can add emails later." };
    const matches = people.filter((p) => nameKey(p.full_name) === nameKey(name));
    const mine = matches.find((p) => p.id === me);
    if (matches.length > 1 && !mine) return { error: `Two people named "${name}" are on file. Add this one from Building & Owners.` };
    named.push({ unitId: r.unitId, name, personId: (mine ?? matches[0])?.id ?? null });
  }
  return named.length ? { named } : { error: "Enter at least one name, or skip this for now." };
}

/** The new people to add, once each. */
export function newPeople(named: NamedUnit[]): string[] {
  const seen = new Map<string, string>();
  for (const n of named) if (!n.personId && !seen.has(nameKey(n.name))) seen.set(nameKey(n.name), n.name);
  return [...seen.values()];
}

export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b);
