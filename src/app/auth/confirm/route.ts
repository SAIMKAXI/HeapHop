// Compatibility endpoint for Supabase PKCE email templates that link to /auth/confirm.
// The callback route handles both PKCE codes and token-hash verification.
import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const callback = new URL("/auth/callback", request.url);
  request.nextUrl.searchParams.forEach((value, key) => callback.searchParams.append(key, value));
  if (!callback.searchParams.has("next") && callback.searchParams.get("type") === "invite") {
    callback.searchParams.set("next", "/reset-password");
  }
  return NextResponse.redirect(callback);
}
