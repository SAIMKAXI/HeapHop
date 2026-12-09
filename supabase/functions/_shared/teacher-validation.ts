const UNSAFE = /[<>{}\[\]\x60$\\\u0000-\u001f\u007f]/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const EMAIL_UNSAFE = /[<>"'\x60\\\u0000-\u0020\u007f]/;
const COMMON = ["password", "12345678", "qwerty", "heaphop", "letmein", "welcome", "iloveyou", "admin", "abc123"];

function cleanText(raw: unknown, min: number, max: number): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  return value.length >= min && value.length <= max && !UNSAFE.test(value) ? value : null;
}

function passwordProblem(password: unknown, email: string): string | null {
  if (typeof password !== "string" || password.length < 10) return "Use at least 10 characters.";
  if (new TextEncoder().encode(password).length > 72) return "Keep the password under 72 bytes.";
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
  if (kinds < 3) return "Mix at least three of lowercase, uppercase, numbers and symbols.";
  const lower = password.toLowerCase();
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  if (local.length >= 3 && lower.includes(local)) return "Do not build the password from the email address.";
  if (COMMON.some((word) => lower.includes(word)) || /^(.)\1+$/.test(password)) return "That password is too easy to guess.";
  return null;
}

export interface TeacherAccountValues {
  fullName: string;
  email: string;
  university: string;
  password: string;
}

export function validateTeacherAccountPayload(raw: unknown): TeacherAccountValues | null {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as Record<string, unknown>;
  const fullName = cleanText(input.fullName, 2, 80);
  const university = cleanText(input.university, 2, 120);
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = input.password;
  if (!fullName || !university || !email || email.length > 254 || !EMAIL.test(email) || EMAIL_UNSAFE.test(email)) return null;
  if (passwordProblem(password, email)) return null;
  return { fullName, email, university, password: password as string };
}

export function validateTeacherPassword(raw: unknown, email: string): string | null {
  return passwordProblem(raw, email);
}
