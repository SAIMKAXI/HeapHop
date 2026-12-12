// Reads the authenticator assurance level ("aal1" or "aal2") from an access token.
// Call this only after Auth getUser(token) has accepted the token: getUser verifies the
// signature, so the payload can then be trusted.
export function tokenAal(accessToken: string): string | null {
  const payload = accessToken.split(".")[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const claims = JSON.parse(atob(base64)) as Record<string, unknown>;
    return typeof claims.aal === "string" ? claims.aal : null;
  } catch {
    return null;
  }
}
