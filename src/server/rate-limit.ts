// Rate limits for sign-up, login, MFA codes and privileged writes.
// The database RPC is restricted to service_role. This server signs the exact request
// sent to the rate-limit Edge Function; the Edge Function verifies it before using its
// server-only Supabase key to call the RPC. The browser never receives the signing secret.
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { supabaseEnv } from "./supabase";

export const RULES = {
  signupIp: { max: 5, seconds: 3600 },
  loginIp: { max: 20, seconds: 600 },
  loginEmail: { max: 8, seconds: 600 },
  mfaUser: { max: 10, seconds: 600 },
  passwordUser: { max: 5, seconds: 600 },
  resetIp: { max: 5, seconds: 3600 },
  resetEmail: { max: 3, seconds: 3600 },
  teacherPasswordChange: { max: 5, seconds: 3600 },
  adminDelete: { max: 10, seconds: 600 },
  adminCreateTeacher: { max: 5, seconds: 3600 },
  teacherCreateLesson: { max: 20, seconds: 3600 },
  teacherWriteLesson: { max: 60, seconds: 3600 },
  teacherDeleteLesson: { max: 10, seconds: 3600 },
  teacherRotateClassroomCode: { max: 15, seconds: 3600 },
  teacherShareLesson: { max: 30, seconds: 3600 },
  studentJoinClassroom: { max: 10, seconds: 3600 },
  teacherUploadMaterial: { max: 20, seconds: 3600 },
  teacherDeleteMaterial: { max: 10, seconds: 3600 },
  teacherShareMaterial: { max: 30, seconds: 3600 },
  teacherRemoveClassroomMember: { max: 20, seconds: 3600 },
  teacherCreateClassroom: { max: 10, seconds: 3600 },
  teacherUpdateClassroom: { max: 30, seconds: 3600 },
  teacherDecideJoinRequest: { max: 100, seconds: 3600 },
  studentCancelJoinRequest: { max: 20, seconds: 3600 },
} as const;

export type RateLimitRule = keyof typeof RULES;

export function signRateLimitRequest(secret: string, timestamp: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

/** Stable HMAC bucket key retained for existing privileged-action tests and callers. */
export function bucketKey(secret: string, rule: string, who: string): string {
  return createHmac("sha256", secret).update(`${rule}\u0000${who}`).digest("hex");
}

/** The visitor's IP as Vercel reports it (the first x-forwarded-for entry). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}

/** True if this attempt is allowed. Fails closed if configuration or the signed endpoint is unavailable. */
export async function allow(rule: RateLimitRule, who: string): Promise<boolean> {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) throw new Error("RATE_LIMIT_SECRET is not configured.");
  const policy = RULES[rule];
  if (!policy || typeof who !== "string" || who.length < 1 || who.length > 320 || /[\u0000-\u001f\u007f]/.test(who)) return false;

  const { url, key } = supabaseEnv();
  const timestamp = Math.floor(Date.now() / 1000).toString();
  // Hash the identity before it leaves Vercel. The Edge Function sees only the opaque bucket key.
  const rawBody = JSON.stringify({ rule, key: bucketKey(secret, rule, who), max: policy.max, seconds: policy.seconds });
  const signature = signRateLimitRequest(secret, timestamp, rawBody);
  const endpoint = new URL("functions/v1/rate-limit", url.endsWith("/") ? url : `${url}/`);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      cache: "no-store",
      headers: {
        apikey: key,
        "content-type": "application/json",
        "x-heaphop-timestamp": timestamp,
        "x-heaphop-signature": signature,
      },
      body: rawBody,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const result: unknown = await response.json();
    return typeof result === "object" && result !== null && "allowed" in result && result.allowed === true;
  } catch {
    return false;
  }
}
