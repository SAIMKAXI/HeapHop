const UNSAFE = /[<>{}\[\]\x60$\\\u0000-\u001f\u007f]/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const EMAIL_UNSAFE = /[<>"'\x60\\\u0000-\u0020\u007f]/;

function squash(value: string): string {
  return value.normalize("NFC").replace(/\s+/g, " ").trim();
}

function cleanText(raw: unknown, min: number, max: number): string | null {
  if (typeof raw !== "string") return null;
  const value = squash(raw);
  if (value.length < min || value.length > max || UNSAFE.test(value)) return null;
  return value;
}

export interface TeacherInviteValues {
  fullName: string;
  email: string;
  university: string;
}

export function validateTeacherInvitePayload(raw: unknown): TeacherInviteValues | null {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as Record<string, unknown>;
  const fullName = cleanText(input.fullName, 2, 80);
  const university = cleanText(input.university, 2, 120);
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";

  if (!fullName || !university || !email || email.length > 254 || !EMAIL.test(email) || EMAIL_UNSAFE.test(email)) {
    return null;
  }

  return { fullName, email, university };
}

export function isSafeTeacherInviteRedirect(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 600) return false;
  try {
    const redirect = new URL(raw);
    if (redirect.origin !== "https://heaphop.vercel.app" || redirect.hash !== "") return false;
    const newInviteRoute =
      redirect.pathname === "/accept-teacher-invitation" && redirect.search === "";
    const legacyRoute =
      redirect.pathname === "/auth/callback" &&
      redirect.searchParams.size === 1 &&
      redirect.searchParams.get("next") === "/reset-password";
    return newInviteRoute || legacyRoute;
  } catch {
    return false;
  }
}
