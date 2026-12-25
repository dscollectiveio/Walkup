/** Pages whose forms keep working while a building is read-only: the plan, people and access, safety, and a person's own pages. */
const OPEN_PATHS = ["/account", "/billing", "/building", "/owner", "/admin", "/repairs/emergency-info", "/invite"];

export function staysOpen(pathname: string): boolean {
  return OPEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Set for one second when a change was refused, so the banner can say nothing was saved. Holds only a time. */
export const READ_ONLY_COOKIE = "walkup_read_only_refused";

/** Whether a database error body is the read-only refusal (hint 'read_only', migration 0120). */
export function isReadOnlyRefusal(body: string): boolean {
  try {
    return (JSON.parse(body) as { hint?: unknown } | null)?.hint === "read_only";
  } catch {
    return false;
  }
}
