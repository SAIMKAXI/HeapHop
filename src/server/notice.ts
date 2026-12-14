// One-time messages after an action ("Material deleted.", "That classroom is full.").
//
// They used to ride in the address as ?deleted=1 or ?error=full, so anyone could type a message
// onto a page. Now the address carries one opaque token: the message key and an expiry,
// encrypted and authenticated with AES-256-GCM under a key derived from a server secret. Editing
// the token, or using it after two minutes, shows nothing. The page then removes it from the
// address bar (see ForgetNotice), so a reload doesn't show the message again.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const LIFETIME_SECONDS = 120;
const KEY_PATTERN = /^[a-z][a-zA-Z]{0,30}(:[a-zA-Z0-9]{1,30})?$/;

function secretKey(): Buffer | null {
  const secret = process.env.NOTICE_SECRET ?? process.env.RATE_LIMIT_SECRET;
  if (!secret || secret.length < 16) return null;
  return createHash("sha256").update("heaphop-notice-v1:" + secret).digest();
}

/** The path with a notice token added; without a server secret, just the path. */
export function withNotice(path: string, key: string, now = Date.now()): string {
  const secret = secretKey();
  if (!secret || !KEY_PATTERN.test(key)) return path;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ k: key, e: Math.floor(now / 1000) + LIFETIME_SECONDS }), "utf8"), cipher.final()]);
  const token = Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64url");
  return `${path}${path.includes("?") ? "&" : "?"}n=${token}`;
}

/** The notice key in a token, or undefined when it is missing, altered or expired. */
export function readNotice(raw: unknown, now = Date.now()): string | undefined {
  const secret = secretKey();
  if (!secret || typeof raw !== "string" || raw.length > 200 || !/^[A-Za-z0-9_-]+$/.test(raw)) return undefined;
  try {
    const data = Buffer.from(raw, "base64url");
    if (data.length < 12 + 16 + 2) return undefined;
    const decipher = createDecipheriv("aes-256-gcm", secret, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(data.length - 16));
    const text = Buffer.concat([decipher.update(data.subarray(12, data.length - 16)), decipher.final()]).toString("utf8");
    const { k, e } = JSON.parse(text) as { k?: unknown; e?: unknown };
    if (typeof k !== "string" || !KEY_PATTERN.test(k) || typeof e !== "number" || e * 1000 < now) return undefined;
    return k;
  } catch {
    return undefined;
  }
}

/** Splits "error:full" into the kind and the name; a plain key is a success notice. */
export function noticeParts(key: string | undefined): { error?: string; ok?: string } {
  if (!key) return {};
  return key.startsWith("error:") ? { error: key.slice("error:".length) } : { ok: key };
}
