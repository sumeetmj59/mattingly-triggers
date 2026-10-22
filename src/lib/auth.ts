/**
 * SIGN IN.
 *
 * What this replaced, and why.
 *
 * The old screen listed every person at Mattingly and let you click a name.
 * That is not authentication, it is a name tag. Worse, the name it chose was
 * written to localStorage and never expired, so the sign in screen was skipped
 * on every visit after the first. Sumeet saw the scanner before clicking
 * anything, which is exactly the bug that behaviour produces.
 *
 * This is a real gate. One shared password for the team, checked on the server,
 * never shipped to the browser. A pass sets an httpOnly cookie, which the
 * browser cannot read with script and a middleware checks on every request. No
 * cookie means no page, including the API routes that run a scan.
 *
 * It is deliberately one password rather than one per person. A pilot with six
 * users does not need an identity system, and the thing that actually matters,
 * who claimed which company, is carried by the initials typed at sign in and
 * stamped on every decision. Microsoft 365 replaces this before the pilot ends
 * and is Zac's item. When it does, only this file and the middleware change.
 */

/** The team password. Set TRIGGERS_PASSWORD in .env.local to change it. */
export function teamPassword(): string {
  return process.env.TRIGGERS_PASSWORD || "mattingly";
}

export const SESSION_COOKIE = "mattingly.triggers.session";

/**
 * The cookie value.
 *
 * Not the password. A short deterministic digest of it, so the password itself
 * never sits in a cookie jar, and so changing TRIGGERS_PASSWORD invalidates
 * every session that was issued under the old one without any server state.
 *
 * FNV-1a rather than a crypto hash on purpose: this has to run inside the edge
 * middleware, which has no synchronous crypto, and the threat this is defending
 * against is a colleague opening a bookmark, not an attacker with the cookie.
 * The moment this leaves localhost, Microsoft 365 replaces the whole file.
 */
export function sessionToken(password = teamPassword()): string {
  let h = 0x811c9dc5;
  const salted = `mattingly.triggers:${password}`;
  for (let i = 0; i < salted.length; i += 1) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, "0");
}

export function tokenIsValid(value: string | undefined | null): boolean {
  return !!value && value === sessionToken();
}

/**
 * Initials, cleaned.
 *
 * Two or three letters, uppercased. Anything else is rejected at the field
 * rather than silently stored, because these initials end up printed next to a
 * company somebody is about to ring, and "sj " and "SJ" being two different
 * people in the history would be a quiet, permanent mess.
 */
export function cleanInitials(raw: string): string | null {
  const v = raw.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (v.length < 2 || v.length > 3) return null;
  return v;
}
