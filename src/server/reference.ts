// The reference code shown to a student whose account is disabled, and the pre-written email to
// support asking for a review. The code is an HMAC of the email with a server-only secret
// (HH-XXXX-XXXX); the admin page shows the same code next to each disabled account, so support can
// find the account at once. Web Crypto only, so it also runs in the proxy.
import { supportMailto } from "../ui/site/links";

const PATTERN = /^HH-[0-9A-F]{4}-[0-9A-F]{4}$/;

export async function accountReference(secret: string, email: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`account-reference\u0000${email.trim().toLowerCase()}`)));
  const hex = [...mac.slice(0, 4)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `HH-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

/** The reference code for an email, or null when the server has no secret to make one. */
export async function referenceFor(email: string | null | undefined): Promise<string | null> {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret || !email) return null;
  return accountReference(secret, email);
}

export const isReference = (v: unknown): v is string => typeof v === "string" && PATTERN.test(v);

/** An email to support with a polite, pre-written request to review a disabled account. */
export function reviewMailto(reference: string | null): string {
  const title = reference ? `Account review request (${reference})` : "Account review request";
  const body = [
    "Hello HeapHop team,",
    "",
    "My HeapHop account has been disabled, and I believe this may be a mistake. I would be grateful if you could review it.",
    "",
    ...(reference ? [`Reference code: ${reference}`, ""] : []),
    "Anything you would like us to know (optional):",
    "",
    "",
    "---",
    "Please send this from the email address of your HeapHop account. Never send your password.",
  ].join("\n");
  return supportMailto(title, body);
}
