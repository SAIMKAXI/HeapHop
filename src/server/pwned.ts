// Leaked-password check (the free Have I Been Pwned "Pwned Passwords" range API).
// Supabase only offers this switch on paid plans, so HeapHop checks new passwords itself.
// Only the first five characters of the password's SHA-1 hash leave the server (k-anonymity),
// and the answer is padded so its size says nothing either. If the service can't be reached,
// the password is allowed: an outage must not stop people from signing up or resetting.
import { createHash } from "node:crypto";

export const LEAKED_PASSWORD = "This password has appeared in a data breach elsewhere. Choose a different one.";

/** True when `body` (one "SUFFIX:COUNT" per line) lists `suffix` with a count above zero. */
export function rangeHasSuffix(body: string, suffix: string): boolean {
  const wanted = suffix.toUpperCase();
  return body.split(/\r?\n/).some((line) => {
    const [hash, count] = line.trim().split(":");
    return hash?.toUpperCase() === wanted && Number(count) > 0;
  });
}

export async function isLeakedPassword(password: string): Promise<boolean> {
  const base = (process.env.PWNED_PASSWORDS_URL ?? "https://api.pwnedpasswords.com").replace(/\/$/, "");
  if (base === "off") return false;
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  try {
    const res = await fetch(`${base}/range/${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true", "User-Agent": "HeapHop password check" },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    return rangeHasSuffix(await res.text(), hash.slice(5));
  } catch {
    return false;
  }
}
