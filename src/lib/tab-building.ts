/**
 * Which building this browser tab was opened for (DECISIONS #72). Another tab can switch buildings while a form sits open
 * here, so every save says which building it was meant for and which switch that was (`opened_for` from my_buildings), and
 * the database refuses it if anything was switched since. It is only ever compared, never used to choose.
 */
export const BUILDING_HEADER = "x-walkup-building";
/** Set for one second when a save was refused, so the page is drawn again and says so. Holds only a time. */
export const SWITCHED_COOKIE = "walkup_switched_building";

const CLAIM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.\d{1,20})?$/;

/** What the server passes on: a building id, or "none" when a save didn't say (refused for someone with several buildings). */
export function buildingClaim(value: string | null | undefined): string {
  return value && CLAIM.test(value) ? value : "none";
}

/** Whether a database error body is the "you switched buildings" refusal (hint 'switched_building', migration 0122). */
export function isSwitchedRefusal(body: string): boolean {
  try {
    return (JSON.parse(body) as { hint?: unknown } | null)?.hint === "switched_building";
  } catch {
    return false;
  }
}

// Kept on the page itself, not in this file: a build may load this file twice, and both copies must agree.
const tab = globalThis as { walkupTabBuilding?: string | null };

/** The first building the tab shows is kept until the page is loaded again or the person signs out. */
export function holdTabBuilding(id: string | null) {
  tab.walkupTabBuilding = id === null ? null : tab.walkupTabBuilding ?? id;
}

/** Back from the bank's own site: the tab belongs to the building the trip began in. */
export function resumeTabBuilding(id: string | null) {
  if (id) tab.walkupTabBuilding = id;
}

export function tabBuilding(): string | null {
  return (tab.walkupTabBuilding ??= document.documentElement.dataset.building ?? null);
}

/** Adds the tab's building to a form save or button press. Everything else goes through untouched. */
export function withTabBuilding(init: RequestInit | undefined, building: string | null): RequestInit | undefined {
  if (!init?.headers || !building) return init;
  const headers = new Headers(init.headers);
  if (!headers.has("next-action")) return init;
  headers.set(BUILDING_HEADER, building);
  return { ...init, headers };
}
