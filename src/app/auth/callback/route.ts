import { withNotice } from "@/server/notice";
// Email links for sign-up, invitations and password reset land here. Supabase may return
// a PKCE code (exchanged with the browser session) or a token hash (verified as an email OTP).
// Support both without changing the existing sign-up and reset flow.
import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { AFTER_AUTH_COOKIE } from "@/server/policy";
import { serverSupabase } from "@/server/supabase";
import { safeNext } from "@/server/validate";

const EMAIL_OTP_TYPES = ["signup", "invite", "magiclink", "recovery", "email_change", "email"] as const;
type EmailOtpType = (typeof EMAIL_OTP_TYPES)[number];

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const rawType = request.nextUrl.searchParams.get("type");
  const target = new URL(withNotice("/login", "confirmed"), request.url);

  try {
    const supabase = await serverSupabase();

    if (code && /^[\w-]{10,200}$/.test(code)) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return finish(request);
    }

    if (
      tokenHash &&
      tokenHash.length >= 10 &&
      tokenHash.length <= 512 &&
      EMAIL_OTP_TYPES.includes(rawType as EmailOtpType)
    ) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: rawType as EmailOtpType,
      });
      if (!error) return finish(request);
    }
  } catch {
    // Fall through: an invalid or expired link should ask the visitor to sign in.
  }

  return NextResponse.redirect(target);
}

async function finish(request: NextRequest) {
  const store = await cookies();
  const inviteFallback = request.nextUrl.searchParams.get("type") === "invite" ? "/reset-password" : "/learn";
  const requestedNext = safeNext(request.nextUrl.searchParams.get("next"), inviteFallback);
  const next = safeNext(store.get(AFTER_AUTH_COOKIE)?.value, requestedNext);
  store.delete(AFTER_AUTH_COOKIE);
  return NextResponse.redirect(new URL(next, request.url));
}
