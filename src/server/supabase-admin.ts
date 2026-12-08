import "server-only";

import { createClient } from "@supabase/supabase-js";
import { isSafeSupabaseTarget } from "./policy";

/**
 * Privileged Supabase client for server-side administrative operations only.
 *
 * SUPABASE_SECRET_KEY is preferred. SUPABASE_SERVICE_ROLE_KEY remains supported
 * for projects still using the legacy JWT-based key. Neither variable may use
 * a NEXT_PUBLIC_ prefix or be imported into browser code.
 */
export function adminSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Teacher invitations require SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY.");
  }
  if (!isSafeSupabaseTarget(url)) throw new Error("The teacher CMS Preview must use its dedicated test Supabase project.");

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
