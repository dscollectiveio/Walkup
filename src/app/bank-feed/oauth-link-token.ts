"use client";

/**
 * Carries a Plaid Link token across an OAuth redirect. An OAuth institution
 * (most large US banks in production) sends the browser away and back;
 * Plaid requires re-opening Link with the *same* link token plus
 * receivedRedirectUri, not a freshly minted one. localStorage, not
 * sessionStorage — the redirect can land in a different browsing context.
 *
 * A reconnect (Link's update mode) carries the connection id alongside, so
 * the return page knows to mark that connection repaired rather than try to
 * create a new one.
 */
const STORAGE_KEY = "walkup:plaid-link-token";
const RECONNECT_KEY = "walkup:plaid-reconnect-connection";
/** Present when the trip began in the Bank wizard. A flag, never an address, so nothing stored can steer the redirect. */
const SETUP_KEY = "walkup:plaid-from-setup";

export function storeLinkTokenForOAuth(linkToken: string, reconnectConnectionId?: string, fromSetup = false) {
  try {
    localStorage.setItem(STORAGE_KEY, linkToken);
    if (reconnectConnectionId) localStorage.setItem(RECONNECT_KEY, reconnectConnectionId);
    else localStorage.removeItem(RECONNECT_KEY);
    if (fromSetup) localStorage.setItem(SETUP_KEY, "1");
    else localStorage.removeItem(SETUP_KEY);
  } catch {
    // Best-effort — a blocked localStorage just means the OAuth round trip
    // won't survive; non-OAuth institutions are unaffected either way.
  }
}

export function takeLinkTokenForOAuth(): { linkToken: string; reconnectConnectionId: string | null; fromSetup: boolean } | null {
  try {
    const linkToken = localStorage.getItem(STORAGE_KEY);
    const reconnectConnectionId = localStorage.getItem(RECONNECT_KEY);
    const fromSetup = localStorage.getItem(SETUP_KEY) === "1";
    localStorage.removeItem(SETUP_KEY);
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(RECONNECT_KEY);
    return linkToken ? { linkToken, reconnectConnectionId, fromSetup } : null;
  } catch {
    return null;
  }
}

export function clearLinkTokenForOAuth() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(RECONNECT_KEY);
    localStorage.removeItem(SETUP_KEY);
  } catch {
    // Nothing to clean up if storage isn't reachable.
  }
}
