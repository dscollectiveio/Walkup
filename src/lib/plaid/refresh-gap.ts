/** A board admin can ask each bank for fresh balances this often. Every request is billed. */
export const BALANCE_REFRESH_GAP_SECONDS = 300;

/** When "Refresh balances" works again, or null when it works now. */
export function refreshAvailableAt(lastAsked: string | null, now = Date.now()): string | null {
  if (!lastAsked) return null;
  const next = new Date(lastAsked).getTime() + BALANCE_REFRESH_GAP_SECONDS * 1000;
  return next > now ? new Date(next).toISOString() : null;
}
