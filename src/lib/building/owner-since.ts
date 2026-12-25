/**
 * The stand-in start date for someone who owned their unit before the building came to Walkup. Nobody is asked for that
 * date, and it is never shown as one: every place that prints an owner's start date goes through `ownerSince`. It is long
 * ago so that any later sale date works. Migration 0113 saves the same date for imported owners.
 */
export const OWNER_BEFORE_WALKUP = "1900-01-01";

export const isBeforeWalkup = (iso: string) => iso === OWNER_BEFORE_WALKUP;

/** "Owner before Walkup", or the date in the words `format` gives it. */
export function ownerSince(iso: string, format: (iso: string) => string = (d) => d): string {
  return isBeforeWalkup(iso) ? "Owner before Walkup" : `Owner since ${format(iso)}`;
}
