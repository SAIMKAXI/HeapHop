// How strongly a visitor has signed in, worked out from facts the Auth server vouches for: the
// claims of a verified access token and the user record it returned for this request. The user
// record kept in the session cookie is only a copy, so it is never used for these decisions.

/** Two-factor state: does the account have an authenticator, and has this session used it? */
export function twoFactorState(factors: readonly { status: string }[] | undefined, aal: unknown): { hasMfa: boolean; mfaDone: boolean } {
  const hasMfa = (factors ?? []).some((f) => f.status === "verified");
  return { hasMfa, mfaDone: !hasMfa || aal === "aal2" };
}

/** How long after opening an emailed link a new password can be chosen. */
export const EMAIL_LINK_SECONDS = 60 * 60;

// Supabase reports "recovery" for a reset link (PKCE), "invite" for an invitation, and "otp" or
// "magiclink" when the link carried a token hash.
const EMAIL_LINK_METHODS = new Set(["recovery", "invite", "otp", "magiclink"]);

/** True if the session (its token's `amr` claim) was opened from an emailed link a short while ago. */
export function openedByEmailLink(amr: unknown, nowSeconds = Date.now() / 1000): boolean {
  if (!Array.isArray(amr)) return false;
  return amr.some((entry: { method?: unknown; timestamp?: unknown } | null) =>
    typeof entry?.method === "string" && EMAIL_LINK_METHODS.has(entry.method) &&
    typeof entry.timestamp === "number" && nowSeconds - entry.timestamp <= EMAIL_LINK_SECONDS);
}
