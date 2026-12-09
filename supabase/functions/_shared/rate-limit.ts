// Keyed rate-limit buckets for privileged Edge Functions.
// The service-role key is already held only in the Supabase runtime; it is never sent to the database.
export async function rateLimitBucket(secret: string, action: string, userId: string): Promise<string> {
  if (secret.length < 32 || !action || !userId) throw new Error("Invalid rate-limit bucket input.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${action}\u0000${userId}`));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
