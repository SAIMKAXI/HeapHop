// A small stand-in for Supabase's Auth and REST APIs, for the browser tests. It speaks the same
// HTTP as the real service for the calls HeapHop makes (sign-up, password login, refresh, user,
// logout, TOTP MFA, profiles, the university list, the rate-limit and admin functions), so the tests exercise the real
// server code. The database rules themselves (RLS, grants, checks) are tested against the real
// project with SQL; here they are imitated just enough.
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

// ---- universities: the same list and matching rules as the real database (migration
// 20261122085049_universities.sql; src/ui/auth/university-search.ts explains the keys).
/** The file part of a multipart/form-data upload (how storage-js sends a Blob). */
function fileFromMultipart(raw, contentType) {
  const boundary = /boundary=([^;]+)/.exec(contentType)?.[1];
  if (!boundary) return raw;
  const marker = Buffer.from("--" + boundary);
  let at = raw.indexOf(marker);
  while (at !== -1) {
    const next = raw.indexOf(marker, at + marker.length);
    if (next === -1) break;
    const part = raw.subarray(at + marker.length + 2, next - 2);
    const split = part.indexOf("\r\n\r\n");
    const headers = part.subarray(0, split).toString("utf8");
    if (/filename=|name=""/.test(headers)) return Buffer.from(part.subarray(split + 4));
    at = next;
  }
  return raw;
}

/** The one password the fake Have I Been Pwned service reports as leaked. */
export const LEAKED_TEST_PASSWORD = "Breached-Pass-2024!";
const HEC = JSON.parse(readFileSync(new URL("./universities.json", import.meta.url), "utf8"));
const SPELLINGS = new Set(["uni", "univ", "univeristy", "universty", "unversity", "universiti", "universitiy"]);
const FILLER = new Set(["university", "the", "of", "and"]);
const tokens = (t) => String(t ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replaceAll("&", " and ").split(/[^a-z0-9]+/).filter(Boolean).map((w) => (SPELLINGS.has(w) ? "university" : w));
export const uniKey = (t) => tokens(t).join("");
export const uniShortKey = (t) => tokens(t).filter((w) => !FILLER.has(w)).join("");

const SECRET = "fake-supabase-jwt-secret-for-tests-only";
// Shared only by the local E2E server and its test fixture; never used in production.
export const FAKE_RATE_LIMIT_SECRET = "x".repeat(40);
const b64url = (b) => Buffer.from(b).toString("base64url");

function sign(payload) {
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", SECRET).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}
function verify(token) {
  const [h, b, s] = (token ?? "").split(".");
  if (!s || createHmac("sha256", SECRET).update(`${h}.${b}`).digest("base64url") !== s) return null;
  const p = JSON.parse(Buffer.from(b, "base64url").toString());
  return p.exp > Date.now() / 1000 ? p : null;
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(s) {
  let bits = "";
  for (const c of s.replace(/=+$/, "")) bits += BASE32.indexOf(c).toString(2).padStart(5, "0");
  return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2)));
}
/** The current 6-digit TOTP code for a base32 secret (RFC 6238). */
export function totp(secret, at = Date.now()) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export function startFakeSupabase() {
  const users = new Map(); // id -> user
  const profiles = new Map(); // id -> profile
  const workspaces = new Map(); // teacher id -> private workspace row
  const teacherLessons = new Map(); // private teacher-owned lesson drafts
  const teacherMaterials = new Map(); // private teacher-owned files (metadata rows)
  const storageObjects = new Map(); // "teacherId/materialId.ext" -> { bytes }
  const uploadTokens = new Map(); // one-time upload token -> object name
  const readTokens = new Map(); // signed download token -> { name, until }
  const classrooms = new Map(); // id -> { id, teacher_id, name, join_code, join_code_expires_at, archived_at, created_at }
  const memberships = []; // { classroom_id, student_id, joined_at }
  const joinRequests = []; // { classroom_id, student_id, requested_at }
  const lessonShares = []; // { classroom_id, lesson_id, shared_at }
  const materialShares = []; // { classroom_id, material_id, shared_at }
  const savedPrograms = new Map(); // user id -> Map(program id -> row)
  const lessonProgress = []; // { lesson_id, student_id, opened_at, finished_at }
  let captchaRequired = false; // test control: password sign-in needs a CAPTCHA token, as on the live site
  let programsDown = false; // test control: saving and reading programs answers 503
  const auditLog = [];
  let auditId = 0;
  const audit = (actorId, action, targetType, targetId, details = {}) => {
    auditLog.push({ id: ++auditId, occurred_at: new Date(Date.now() + auditId).toISOString(), actor_id: actorId, action, target_type: targetType, target_id: targetId, details });
  };
  const joinCode = () => randomBytes(5).toString("hex").toUpperCase();
  const newClassroom = (teacherId, name = "My Classroom", expiresAt = null) => {
    const row = { id: randomUUID(), teacher_id: teacherId, name, join_code: joinCode(), join_code_expires_at: expiresAt, archived_at: null, created_at: new Date().toISOString() };
    classrooms.set(row.id, row);
    return row;
  };
  const refreshShared = () => {
    for (const lesson of teacherLessons.values()) {
      const times = lessonShares.filter((x) => x.lesson_id === lesson.id).map((x) => x.shared_at).sort();
      lesson.shared_at = times[0] ?? null;
    }
    for (const material of teacherMaterials.values()) {
      const times = materialShares.filter((x) => x.material_id === material.id).map((x) => x.shared_at).sort();
      material.shared_at = times[0] ?? null;
    }
  };
  const refresh = new Map(); // refresh token -> { id, aal }
  const recoveryCodes = new Map(); // user id -> Set of SHA-256 hashes
  let profilesDown = false; // test control: the profile table answers 503
  const joinAttempts = new Map(); // "classroom:student" -> { count, rejectedAt }
  const limits = new Map();
  const codes = new Map(); // one-time code from an email link -> { id, challenge, email }
  const log = [];
  const universities = HEC.map((u, i) => ({ id: i + 1, name: u.name, aliases: u.aliases }));
  const adminKeys = new Map(); // key -> university id (spellings the admin merged or added)
  let keys = new Map();
  const rebuildKeys = () => {
    const best = new Map();
    const add = (k, id, prio) => {
      if (!k) return;
      const b = best.get(k);
      if (!b || prio < b.prio) best.set(k, { prio, ids: new Set([id]) });
      else if (prio === b.prio) b.ids.add(id);
    };
    for (const u of universities) {
      add(uniKey(u.name), u.id, 1);
      for (const a of u.aliases) add(uniKey(a), u.id, 1);
      add(uniShortKey(u.name), u.id, 2);
      for (const a of u.aliases) add(uniShortKey(a), u.id, 2);
      if (u.name.includes(",")) { const c = u.name.replace(/,[^,]*$/, ""); add(uniKey(c), u.id, 2); add(uniShortKey(c), u.id, 2); }
    }
    keys = new Map([...best].filter(([, b]) => b.ids.size === 1).map(([k, b]) => [k, [...b.ids][0]]));
    for (const [k, id] of adminKeys) keys.set(k, id);
  };
  rebuildKeys();
  const resolve = (row) => {
    // The seeded list is Pakistani. Never match its names to an explicitly
    // non-Pakistani account; the same institution name can exist in other countries.
    if (row.country_code && row.country_code !== "PK") {
      row.university_id = null;
      return row;
    }
    const id = keys.get(uniKey(row.university)) ?? keys.get(uniShortKey(row.university));
    const u = id && universities.find((x) => x.id === id);
    row.university_id = u ? u.id : null;
    if (u) row.university = u.name;
    return row;
  };
  const rematch = () => { for (const r of profiles.values()) if (r.university_id == null) resolve(r); };

  const userJson = (u) => ({
    id: u.id, aud: "authenticated", role: "authenticated", email: u.email,
    email_confirmed_at: u.confirmed ? u.created_at : null, confirmed_at: u.confirmed ? u.created_at : null,
    app_metadata: { provider: "email", providers: ["email"], ...u.app_metadata }, user_metadata: u.meta,
    identities: [{ id: u.id, user_id: u.id, provider: "email", identity_id: u.id, identity_data: { sub: u.id, email: u.email } }],
    factors: u.factors.map((f) => ({ id: f.id, factor_type: "totp", status: f.status, friendly_name: f.name, created_at: u.created_at, updated_at: u.created_at })),
    created_at: u.created_at, updated_at: u.created_at,
  });
  // amr lists how the session was opened, newest first; it survives refreshes, like the real service.
  const session = (u, aal = "aal1", amr) => {
    const now = Math.floor(Date.now() / 1000);
    amr ??= [{ method: aal === "aal2" ? "totp" : "password", timestamp: now }];
    const sessionId = randomUUID();
    const access = sign({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", app_metadata: u.app_metadata, aal, amr, session_id: sessionId, iat: now, exp: now + 3600 });
    const rt = randomBytes(16).toString("hex");
    refresh.set(rt, { id: u.id, aal, amr, sessionId });
    return { access_token: access, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: rt, user: userJson(u) };
  };
  // mfa: "session" gives a staff fixture a verified authenticator and signs it in straight to an
  // aal2 session, as if the code step had been completed. The real code step is covered by the
  // account MFA tests and by classroom-governance.test.mjs.
  const addUser = ({ email, password, fullName, university, countryCode = null, role = "student", confirmed = true, mustChangePassword = false, mfa }) => {
    const id = randomUUID();
    // mfa: "factor" gives a verified authenticator without the shortcut, so password sign-in
    // stops at the two-factor step like a real staff login.
    const factors = mfa === "session" || mfa === "factor" ? [{ id: randomUUID(), status: "verified", name: "fixture", secret: "JBSWY3DPEHPK3PXP" }] : [];
    const u = { id, email: email.toLowerCase(), password, meta: { full_name: fullName, university, country_code: countryCode }, app_metadata: mustChangePassword ? { must_change_password: true } : {}, confirmed, factors, sessionAal: mfa === "session" ? "aal2" : undefined, created_at: new Date().toISOString() };
    users.set(id, u);
    profiles.set(id, resolve({ id, full_name: fullName, university, country_code: countryCode, email: u.email, role, disabled: false, created_at: u.created_at }));
    if (role === "teacher") {
      workspaces.set(id, { id: randomUUID(), teacher_id: id, created_at: u.created_at });
      newClassroom(id);
    }
    return u;
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const body = raw.toString("utf8");
    let json = {};
    try { json = body ? JSON.parse(body) : {}; } catch { json = {}; } // file uploads are not JSON
    const send = (status, data, extra = {}) => {
      res.writeHead(status, { "content-type": "application/json", "x-supabase-api-version": "2024-01-01", ...extra });
      res.end(data === undefined ? "" : JSON.stringify(data));
    };
    const fail = (status, code, msg) => send(status, { code: status, error_code: code, msg, message: msg });
    const bearer = verify((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    const me = bearer ? users.get(bearer.sub) : null;
    log.push(`${req.method} ${url.pathname}`);
    const p = url.pathname;

    // ---- test controls
    if (p === "/__test/users" && req.method === "POST") return send(200, userJson(addUser(json)));
    if (p === "/__test/reset" && req.method === "POST") { limits.clear(); return send(200, {}); }
    if (p === "/__test/storage") return send(200, { objects: [...storageObjects.keys()] });
    // down: true answers 503 (an outage); a number answers with that status (e.g. 401, a refused session).
    if (p === "/__test/profiles-down" && req.method === "POST") { profilesDown = json.down; return send(200, {}); }
    if (profilesDown && p === "/rest/v1/profiles" && req.method === "GET") {
      return typeof profilesDown === "number" ? send(profilesDown, { code: "PGRST301", message: "JWT expired" }) : send(503, { message: "temporarily unavailable" });
    }
    if (p === "/__test/captcha" && req.method === "POST") { captchaRequired = url.searchParams.get("on") === "1"; return send(200, {}); }
    if (p === "/__test/programs-reset" && req.method === "POST") { savedPrograms.clear(); return send(200, {}); }
    if (p === "/__test/programs-down" && req.method === "POST") { programsDown = json.down; return send(200, {}); }
    if (p === "/__test/programs") {
      const owner = [...users.values()].find((x) => x.email === url.searchParams.get("email"));
      return send(200, [...(savedPrograms.get(owner?.id)?.values() ?? [])]);
    }
    if (p === "/__test/lesson" && req.method === "POST") {
      const owner = [...users.values()].find((x) => x.email === json.teacherEmail);
      const now = new Date().toISOString();
      const row = { id: randomUUID(), teacher_id: owner.id, title: json.title, summary: json.summary ?? "", topic: "lists",
        code: json.code ?? "int main() { return 0; }", program_input: "", checkpoints: json.checkpoints ?? [], shared_at: null, created_at: now, updated_at: now };
      teacherLessons.set(row.id, row);
      return send(200, row);
    }
    if (p === "/__test/state") return send(200, {
      users: [...users.values()].map((u) => ({ email: u.email, confirmed: u.confirmed, factors: u.factors })),
      profiles: [...profiles.values()],
      sessions: [...refresh.values()].map((r) => ({ email: users.get(r.id)?.email, sessionId: r.sessionId })),
      log,
    });
    if (p === "/__test/confirm" && req.method === "POST") {
      const u = [...users.values()].find((x) => x.email === json.email);
      if (u) u.confirmed = true;
      return send(200, {});
    }

    if (p === "/__test/link") {
      const hit = [...codes.entries()].reverse().find(([, v]) => v.email === url.searchParams.get("email"));
      return send(200, { code: hit?.[0] ?? null });
    }

    // ---- Have I Been Pwned range API (PWNED_PASSWORDS_URL points here). One known leaked password.
    if (p.startsWith("/pwned/range/")) {
      const hash = createHash("sha1").update(LEAKED_TEST_PASSWORD).digest("hex").toUpperCase();
      const prefix = p.slice("/pwned/range/".length).toUpperCase();
      res.writeHead(200, { "content-type": "text/plain" });
      return res.end(prefix === hash.slice(0, 5) ? `0000000000000000000000000000000000A:0\r\n${hash.slice(5)}:3861493\r\n` : "0000000000000000000000000000000000A:0\r\n");
    }

    // ---- auth
    if (p === "/auth/v1/.well-known/jwks.json") return send(200, { keys: [] });
    if (p === "/auth/v1/recover" && req.method === "POST") {
      const u = [...users.values()].find((x) => x.email === String(json.email).toLowerCase());
      if (u) codes.set(randomBytes(12).toString("hex"), { id: u.id, challenge: json.code_challenge, email: u.email });
      return send(200, {}); // same answer either way
    }
    if (p === "/auth/v1/token" && url.searchParams.get("grant_type") === "pkce") {
      const c = codes.get(json.auth_code);
      codes.delete(json.auth_code);
      const ok = c && createHash("sha256").update(json.code_verifier ?? "").digest("base64url") === c.challenge;
      if (!ok) return fail(400, "flow_state_not_found", "invalid flow state, no valid flow state found");
      return send(200, session(users.get(c.id), "aal1", [{ method: "recovery", timestamp: Math.floor(Date.now() / 1000) }]));
    }
    if (p === "/auth/v1/signup" && req.method === "POST") {
      const existing = [...users.values()].find((x) => x.email === String(json.email).toLowerCase());
      if (existing) return send(200, { ...userJson(existing), identities: [] }); // no enumeration
      const u = addUser({ email: json.email, password: json.password, fullName: json.data?.full_name, university: json.data?.university, countryCode: json.data?.country_code ?? null, confirmed: false });
      return send(200, userJson(u));
    }
    if (p === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      if (captchaRequired && !json.gotrue_meta_security?.captcha_token) return fail(400, "captcha_failed", "captcha protection: request disallowed (no captcha_token found)");
      const u = [...users.values()].find((x) => x.email === String(json.email).toLowerCase());
      if (!u || u.password !== json.password) return fail(400, "invalid_credentials", "Invalid login credentials");
      if (!u.confirmed) return fail(400, "email_not_confirmed", "Email not confirmed");
      if (u.banned) return fail(400, "user_banned", "User is banned");
      return send(200, session(u, u.sessionAal ?? "aal1"));
    }
    if (p === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
      const r = refresh.get(json.refresh_token);
      const u = r && users.get(r.id);
      if (!u || u.banned) return fail(400, "refresh_token_not_found", "Invalid Refresh Token");
      refresh.delete(json.refresh_token);
      return send(200, session(u, r.aal, r.amr));
    }
    if (p === "/auth/v1/user" && req.method === "GET") return me ? send(200, userJson(me)) : fail(401, "bad_jwt", "invalid JWT");
    if (p === "/auth/v1/user" && req.method === "PUT") {
      if (!me) return fail(401, "bad_jwt", "invalid JWT");
      if (me.factors.some((f) => f.status === "verified") && bearer.aal !== "aal2") return fail(401, "insufficient_aal", "AAL2 required");
      if (json.password && json.current_password !== undefined && json.current_password !== me.password) {
        return fail(400, "current_password_invalid", "Current password is incorrect");
      }
      if (json.password) me.password = json.password;
      return send(200, userJson(me));
    }
    if (p === "/auth/v1/logout" && req.method === "POST") {
      const scope = url.searchParams.get("scope") ?? "global";
      if (me) {
        for (const [token, active] of refresh) {
          if (active.id !== me.id) continue;
          if (scope === "others" && active.sessionId === bearer.session_id) continue;
          if (scope === "local" && active.sessionId !== bearer.session_id) continue;
          refresh.delete(token);
        }
      }
      return send(204);
    }
    if (p === "/auth/v1/factors" && req.method === "POST") {
      if (!me) return fail(401, "bad_jwt", "invalid JWT");
      const secret = Array.from(randomBytes(20), (b) => BASE32[b % 32]).join("");
      const f = { id: randomUUID(), status: "unverified", name: json.friendly_name, secret };
      me.factors.push(f);
      return send(200, { id: f.id, type: "totp", friendly_name: f.name, totp: { qr_code: "data:image/svg+xml;utf-8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>", secret, uri: `otpauth://totp/HeapHop?secret=${secret}` } });
    }
    const factorRoute = p.match(/^\/auth\/v1\/factors\/([\w-]+)(\/challenge|\/verify)?$/);
    if (factorRoute) {
      if (!me) return fail(401, "bad_jwt", "invalid JWT");
      const f = me.factors.find((x) => x.id === factorRoute[1]);
      if (!f) return fail(404, "mfa_factor_not_found", "Factor not found");
      if (factorRoute[2] === "/challenge") return send(200, { id: randomUUID(), type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
      if (factorRoute[2] === "/verify") {
        if (json.code !== totp(f.secret)) return fail(422, "mfa_verification_failed", "Invalid TOTP code entered");
        f.status = "verified";
        return send(200, session(me, "aal2", [{ method: "totp", timestamp: Math.floor(Date.now() / 1000) }, ...bearer.amr]));
      }
      if (req.method === "DELETE") {
        if (f.status === "verified" && bearer.aal !== "aal2") return fail(401, "insufficient_aal", "AAL2 required");
        me.factors = me.factors.filter((x) => x !== f);
        return send(200, { id: f.id });
      }
    }

    // ---- Signed rate-limit Edge Function (the public RPC is intentionally unavailable).
    if (p === "/functions/v1/rate-limit") {
      if (req.method !== "POST") return send(405, { allowed: false });
      const timestamp = req.headers["x-heaphop-timestamp"] ?? "";
      const signature = req.headers["x-heaphop-signature"] ?? "";
      const at = /^\d{10}$/.test(timestamp) ? Number(timestamp) : NaN;
      if (!Number.isSafeInteger(at) || Math.abs(Math.floor(Date.now() / 1000) - at) > 60) {
        return send(401, { allowed: false });
      }
      if (!/^[0-9a-f]{64}$/.test(signature)) return send(401, { allowed: false });
      const expected = createHmac("sha256", FAKE_RATE_LIMIT_SECRET).update(`${timestamp}.${body}`).digest();
      const supplied = Buffer.from(signature, "hex");
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        return send(401, { allowed: false });
      }
      const policies = {
        signupIp: [100, 3600], signupEmail: [5, 3600], loginIp: [100, 600], loginEmail: [8, 600], mfaUser: [10, 600],
        passwordUser: [5, 600], resetIp: [5, 3600], resetEmail: [3, 3600],
        teacherPasswordChange: [5, 3600], adminDelete: [10, 600], adminCreateTeacher: [5, 3600],
        teacherCreateLesson: [20, 3600], teacherWriteLesson: [60, 3600], teacherDeleteLesson: [10, 3600],
        teacherRotateClassroomCode: [15, 3600], teacherShareLesson: [30, 3600], studentJoinClassroom: [10, 3600],
        teacherUploadMaterial: [20, 3600], teacherDeleteMaterial: [10, 3600], teacherShareMaterial: [30, 3600],
        teacherRemoveClassroomMember: [20, 3600], teacherCreateClassroom: [10, 3600], teacherUpdateClassroom: [30, 3600],
        teacherDecideJoinRequest: [100, 3600], studentCancelJoinRequest: [20, 3600],
      };
      const keys = Object.keys(json).sort().join(",");
      const policy = typeof json.rule === "string" ? policies[json.rule] : undefined;
      if (
        keys !== "key,max,rule,seconds" ||
        !policy ||
        typeof json.key !== "string" ||
        !/^[0-9a-f]{64}$/.test(json.key) ||
        !(Number.isInteger(json.max) && json.max >= 1 && json.max <= policy[0]) ||
        json.seconds !== policy[1]
      ) return send(400, { allowed: false });
      const e = limits.get(json.key);
      const now = Date.now();
      const next = !e || now - e.start > json.seconds * 1000
        ? { start: now, hits: 1 }
        : { start: e.start, hits: e.hits + 1 };
      limits.set(json.key, next);
      return send(200, { allowed: next.hits <= json.max });
    }

    // ---- REST (profiles and functions), imitating the RLS rules of the real project
    // Like private.is_admin() and private.teacher_password_ready(): staff data needs an aal2 session.
    const aal2 = bearer?.aal === "aal2";
    const isAdmin = me && profiles.get(me.id)?.role === "admin" && !profiles.get(me.id)?.disabled && aal2;
    const myProfile = me && profiles.get(me.id);
    const isTeacher = Boolean(me && myProfile?.role === "teacher" && !myProfile.disabled && me.app_metadata?.must_change_password !== true && aal2);
    const isStudent = Boolean(me && myProfile?.role === "student" && !myProfile.disabled);
    const teacherActive = (id) => profiles.get(id)?.role === "teacher" && !profiles.get(id)?.disabled;
    const myClassroom = (id) => { const c = classrooms.get(id); return isTeacher && c && c.teacher_id === me.id ? c : null; };
    const studentIn = (classroomId) => isStudent && memberships.some((m) => m.classroom_id === classroomId && m.student_id === me.id)
      && teacherActive(classrooms.get(classroomId)?.teacher_id);
    const rpcError = (status, code, message) => send(status, { code, message });
    if (p === "/functions/v1/admin-create-teacher-v2" && req.method === "POST") {
      if (!isAdmin) return send(403, { ok: false, code: "forbidden" });
      const email = String(json.email ?? "").toLowerCase();
      if ([...users.values()].some((u) => u.email === email)) return send(409, { ok: false, code: "email_exists" });
      if (!json.password || String(json.password).length < 10) return send(400, { ok: false, code: "weak_password" });
      const created = addUser({ email, password: json.password, fullName: json.fullName, university: json.university, role: "teacher", confirmed: true, mustChangePassword: true });
      audit(me.id, "teacher.created", "account", created.id, { email });
      return send(200, { ok: true });
    }
    if (p === "/functions/v1/admin-delete-teacher" && req.method === "POST") {
      if (!isAdmin) return send(403, { ok: false, code: "forbidden" });
      const targetId = json.targetId;
      const target = profiles.get(targetId);
      if (!target || target.role !== "teacher") return send(404, { ok: false, code: "teacher_not_found" });
      if (String(json.confirmEmail ?? "").toLowerCase() !== target.email.toLowerCase()) return send(400, { ok: false, code: "email_mismatch" });
      const receiverId = json.receiverId;
      const everything = json.deleteEverything === true && receiverId === undefined;
      if (everything) {
        if ([...profiles.values()].some((x) => x.id !== targetId && x.role === "teacher" && !x.disabled)) return send(400, { ok: false, code: "receiver_required" });
        target.disabled = true;
        for (const [id, row] of classrooms) if (row.teacher_id === targetId) {
          classrooms.delete(id);
          for (const list of [memberships, joinRequests, lessonShares, materialShares]) {
            for (let i = list.length - 1; i >= 0; i--) if (list[i].classroom_id === id) list.splice(i, 1);
          }
        }
        for (const [id, row] of teacherLessons) if (row.teacher_id === targetId) teacherLessons.delete(id);
        for (const [id, row] of teacherMaterials) if (row.teacher_id === targetId) { teacherMaterials.delete(id); storageObjects.delete(row.storage_path); }
        audit(me.id, "teacher.deleted", "account", targetId, { email: target.email, content: "deleted" });
        users.delete(targetId);
        profiles.delete(targetId);
        workspaces.delete(targetId);
        for (const [token, entry] of refresh) if (entry.id === targetId) refresh.delete(token);
        return send(200, { ok: true });
      }
      if (receiverId === targetId || !teacherActive(receiverId)) return send(400, { ok: false, code: "receiver_invalid" });
      target.disabled = true;
      // Transfer classrooms (with members and shares), lessons and files before deleting.
      for (const row of classrooms.values()) if (row.teacher_id === targetId) row.teacher_id = receiverId;
      for (const row of teacherLessons.values()) if (row.teacher_id === targetId) row.teacher_id = receiverId;
      for (const row of teacherMaterials.values()) if (row.teacher_id === targetId) row.teacher_id = receiverId;
      audit(me.id, "teacher.content_transferred", "account", targetId, { to_teacher: receiverId });
      audit(me.id, "teacher.deleted", "account", targetId, { email: target.email });
      users.delete(targetId);
      profiles.delete(targetId);
      workspaces.delete(targetId);
      for (const [token, entry] of refresh) if (entry.id === targetId) refresh.delete(token);
      return send(200, { ok: true });
    }
    if (p === "/functions/v1/teacher-password-change" && req.method === "POST") {
      const profile = me && profiles.get(me.id);
      if (!me || profile?.role !== "teacher" || profile.disabled || me.app_metadata?.must_change_password !== true) {
        return send(403, { ok: false, code: "forbidden" });
      }
      const password = json.password;
      if (typeof password !== "string" || password.length < 10) return send(400, { ok: false, code: "invalid_password" });
      me.password = password;
      me.app_metadata = { ...me.app_metadata, must_change_password: false };
      return send(200, { ok: true });
    }
    if (p === "/rest/v1/profiles") {
      if (!me) return send(401, { code: "42501", message: "permission denied for table profiles" });
      const idEq = url.searchParams.get("id")?.replace(/^eq\./, "");
      if (req.method === "PATCH") {
        const row = profiles.get(idEq);
        if (row && idEq === me.id && !row.disabled) {
          const bad = Object.keys(json).filter((k) => !["full_name", "university", "country_code"].includes(k));
          if (bad.length) return send(401, { code: "42501", message: "permission denied for table profiles" });
          Object.assign(row, json);
          if ("university" in json || "country_code" in json) resolve(row);
          if ((req.headers.prefer ?? "").includes("return=representation")) {
            const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
            const out = cols[0] === "*" ? row : Object.fromEntries(cols.map((c) => [c, row[c]]));
            return send(200, (req.headers.accept ?? "").includes("vnd.pgrst.object") ? out : [out]);
          }
        }
        return send(204);
      }
      let rows = [...profiles.values()].filter((r) => isAdmin || r.id === me.id);
      if (idEq) rows = rows.filter((r) => r.id === idEq);
      if (url.searchParams.get("order") === "created_at.desc") rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
      rows = rows.map((r) => (cols[0] === "*" ? r : Object.fromEntries(cols.map((c) => [c, r[c]]))));
      if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) {
        return rows.length === 1 ? send(200, rows[0]) : send(406, { code: "PGRST116", details: `The result contains ${rows.length} rows`, message: "JSON object requested, multiple (or no) rows returned" });
      }
      return send(200, rows);
    }
    if (p === "/rest/v1/teacher_workspaces" && req.method === "GET") {
      if (!me) return send(401, { code: "42501", message: "permission denied for table teacher_workspaces" });
      const own = profiles.get(me.id);
      let rows = [...workspaces.values()].filter((row) =>
        isAdmin || (row.teacher_id === me.id && own?.role === "teacher" && !own.disabled && me.app_metadata?.must_change_password !== true && aal2)
      );
      const teacherId = url.searchParams.get("teacher_id")?.replace(/^eq\./, "");
      if (teacherId) rows = rows.filter((row) => row.teacher_id === teacherId);
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
      const selected = rows.map((row) => cols[0] === "*" ? row : Object.fromEntries(cols.map((c) => [c, row[c]])));
      if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) {
        return selected.length === 1
          ? send(200, selected[0])
          : send(406, { code: "PGRST116", details: `The result contains ${selected.length} rows`, message: "JSON object requested, multiple (or no) rows returned" });
      }
      return send(200, selected);
    }
    // ---- Storage for teacher materials (bucket "teacher-materials"), with the RLS rules of
    // supabase/migrations: teachers write and delete under their own folder; teachers read their
    // own files and enrolled students read files shared with their classroom.
    // One-time upload links (createSignedUploadUrl), used by the browser directly, so with CORS.
    const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "PUT, OPTIONS", "access-control-allow-headers": "content-type, x-upsert" };
    const signRoute = p.match(/^\/storage\/v1\/object\/upload\/sign\/teacher-materials\/(.+)$/);
    if (signRoute && req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
    if (signRoute && req.method === "POST") {
      const name = decodeURIComponent(signRoute[1]);
      if (!isTeacher || !name.startsWith(me.id + "/") || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|docx|cpp|cc|cxx|h|hpp)$/i.test(name)) {
        return send(403, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
      }
      const token = randomBytes(16).toString("hex");
      uploadTokens.set(token, name);
      return send(200, { url: `/object/upload/sign/teacher-materials/${name}?token=${token}` });
    }
    if (signRoute && req.method === "PUT") {
      const name = decodeURIComponent(signRoute[1]);
      const token = url.searchParams.get("token");
      const reply = (status, data) => { res.writeHead(status, { "content-type": "application/json", ...cors }); res.end(JSON.stringify(data)); };
      if (!token || uploadTokens.get(token) !== name) return reply(400, { statusCode: "403", error: "InvalidSignature", message: "The signature is invalid" });
      if (raw.length > 10 * 1024 * 1024) return reply(413, { statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" });
      if (storageObjects.has(name)) return reply(409, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
      uploadTokens.delete(token);
      storageObjects.set(name, { bytes: raw });
      return reply(200, { Key: "teacher-materials/" + name });
    }
    // Signed download links (createSignedUrl): made by a reader, opened by the browser.
    const readSign = p.match(/^\/storage\/v1\/object\/sign\/teacher-materials\/(.+)$/);
    if (readSign && req.method === "POST") {
      const name = decodeURIComponent(readSign[1]);
      const material = [...teacherMaterials.values()].find((m) => m.storage_path === name);
      const readable = (isTeacher && name.startsWith(me.id + "/")) || (material && materialShares.some((x) => x.material_id === material.id && studentIn(x.classroom_id)));
      if (!readable || !storageObjects.has(name)) return send(400, { statusCode: "404", error: "not_found", message: "Object not found" });
      const token = randomBytes(16).toString("hex");
      readTokens.set(token, { name, until: Date.now() + Number(json.expiresIn ?? 60) * 1000 });
      return send(200, { signedURL: `/object/sign/teacher-materials/${name}?token=${token}` });
    }
    if (readSign && req.method === "GET") {
      const name = decodeURIComponent(readSign[1]);
      const grant = readTokens.get(url.searchParams.get("token") ?? "");
      const object = storageObjects.get(name);
      if (!grant || grant.name !== name || grant.until < Date.now() || !object) return send(400, { statusCode: "400", error: "InvalidJWT", message: "invalid signature" });
      const type = name.endsWith(".pdf") ? "application/pdf" : name.endsWith(".docx") ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/plain; charset=utf-8";
      const headers = { "content-type": type };
      if (url.searchParams.has("download")) headers["content-disposition"] = `attachment; filename="${url.searchParams.get("download") || "file"}"`;
      res.writeHead(200, headers);
      return res.end(object.bytes);
    }
    const objectRoute = p.match(/^\/storage\/v1\/object\/teacher-materials(?:\/(.+))?$/);
    if (objectRoute) {
      const name = objectRoute[1] ? decodeURIComponent(objectRoute[1]) : "";
      const ownFolder = isTeacher && name.startsWith(me.id + "/");
      if (req.method === "POST" && name) {
        if (!ownFolder || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|docx|cpp|cc|cxx|h|hpp)$/i.test(name)) return send(403, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
        if (storageObjects.has(name)) return send(409, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
        storageObjects.set(name, { bytes: fileFromMultipart(raw, req.headers["content-type"] ?? ""), contentType: "application/octet-stream" });
        return send(200, { Id: randomUUID(), Key: "teacher-materials/" + name });
      }
      if (req.method === "DELETE" && !name) {
        const removed = [];
        for (const prefix of json.prefixes ?? []) {
          if (isTeacher && prefix.startsWith(me.id + "/") && storageObjects.delete(prefix)) removed.push({ name: prefix, bucket_id: "teacher-materials" });
        }
        return send(200, removed);
      }
      if (req.method === "GET" && name) {
        const material = [...teacherMaterials.values()].find((m) => m.storage_path === name);
        const readable = ownFolder || (material && materialShares.some((x) => x.material_id === material.id && studentIn(x.classroom_id)));
        const object = storageObjects.get(name);
        if (!readable || !object) return send(400, { statusCode: "404", error: "not_found", message: "Object not found" });
        res.writeHead(200, { "content-type": "application/octet-stream" });
        return res.end(object.bytes);
      }
    }
    if (p === "/rest/v1/teacher_materials" && req.method === "POST") {
      if (!isTeacher || json.teacher_id !== me.id) return send(403, { code: "42501", message: "new row violates row-level security policy" });
      if (!["pdf", "docx", "cpp", "cc", "cxx", "h", "hpp"].includes(json.file_extension)) return send(400, { code: "23514", message: "violates check constraint" });
      const now = new Date().toISOString();
      const row = { description: "", topic_slug: null, shared_at: null, ...json, created_at: now, updated_at: now };
      teacherMaterials.set(row.id, row);
      audit(me.id, "material.uploaded", "material", row.id, { title: row.title });
      return send(201, undefined);
    }
    if (p === "/rest/v1/teacher_materials" && req.method === "PATCH") {
      // Only the columns granted by 20261225165949_edit_material_details.sql.
      if (Object.keys(json).some((key) => !["title", "description", "topic_slug"].includes(key))) return send(403, { code: "42501", message: "permission denied for table teacher_materials" });
      const row = teacherMaterials.get(url.searchParams.get("id")?.replace(/^eq\./, ""));
      const own = row && isTeacher && row.teacher_id === me.id;
      if (own) Object.assign(row, json, { updated_at: new Date().toISOString() });
      return send(200, own ? { id: row.id } : null);
    }
    if (p === "/rest/v1/teacher_materials" && req.method === "DELETE") {
      const idEq = url.searchParams.get("id")?.replace(/^eq\./, "");
      const row = idEq && teacherMaterials.get(idEq);
      const rows = row && isTeacher && row.teacher_id === me.id ? [row] : [];
      for (const r of rows) {
        teacherMaterials.delete(r.id);
        for (let i = materialShares.length - 1; i >= 0; i--) if (materialShares[i].material_id === r.id) materialShares.splice(i, 1);
        audit(me.id, "material.deleted", "material", r.id, { title: r.title });
      }
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
      const out = rows.map((r) => cols[0] === "*" ? r : Object.fromEntries(cols.map((c) => [c, r[c]])));
      if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) return out.length === 1 ? send(200, out[0]) : send(406, { code: "PGRST116", details: `The result contains ${out.length} rows`, message: "JSON object requested, multiple (or no) rows returned" });
      return send(200, out);
    }
    if (p === "/rest/v1/teacher_materials" && req.method === "GET") {
      if (!me) return send(401, { code: "42501", message: "permission denied for table teacher_materials" });
      const profile = profiles.get(me.id);
      const activeTeacher = profile?.role === "teacher" && !profile.disabled && me.app_metadata?.must_change_password !== true && aal2;
      let rows = activeTeacher ? [...teacherMaterials.values()].filter((row) => row.teacher_id === me.id)
        : [...teacherMaterials.values()].filter((row) => materialShares.some((x) => x.material_id === row.id && studentIn(x.classroom_id)));
      for (const column of ["id", "teacher_id"]) {
        const wanted = url.searchParams.get(column)?.replace(/^eq\./, "");
        if (wanted) rows = rows.filter((row) => row[column] === wanted);
      }
      if (url.searchParams.get("order") === "created_at.desc") rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
      const out = rows.map((row) => cols[0] === "*" ? row : Object.fromEntries(cols.map((c) => [c, row[c]])));
      if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) {
        return out.length === 1 ? send(200, out[0]) : send(406, { code: "PGRST116", details: `The result contains ${out.length} rows`, message: "JSON object requested, multiple (or no) rows returned" });
      }
      return send(200, out);
    }
    if (p === "/rest/v1/teacher_lessons") {
      if (!me) return send(401, { code: "42501", message: "permission denied for table teacher_lessons" });
      const profile = profiles.get(me.id);
      const activeTeacher = profile?.role === "teacher" && !profile.disabled && me.app_metadata?.must_change_password !== true && aal2;
      const idEq = url.searchParams.get("id")?.replace(/^eq\./, "");
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
      const isObject = (req.headers.accept ?? "").includes("vnd.pgrst.object");
      const selected = (rows) => rows.map((row) => cols[0] === "*" ? row : Object.fromEntries(cols.map((c) => [c, row[c]])));
      const respond = (rows, status = 200) => {
        const rowsOut = selected(rows);
        if (isObject) {
          return rowsOut.length === 1
            ? send(status, rowsOut[0])
            : send(406, { code: "PGRST116", details: `The result contains ${rowsOut.length} rows`, message: "JSON object requested, multiple (or no) rows returned" });
        }
        return send(status, rowsOut);
      };

      if (req.method === "GET") {
        let rows = activeTeacher ? [...teacherLessons.values()].filter((row) => row.teacher_id === me.id)
          : [...teacherLessons.values()].filter((row) => lessonShares.some((x) => x.lesson_id === row.id && studentIn(x.classroom_id)));
        if (idEq) rows = rows.filter((row) => row.id === idEq);
        if (url.searchParams.get("order") === "updated_at.desc") rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        if (url.searchParams.has("limit")) rows = rows.slice(0, Number(url.searchParams.get("limit")));
        return respond(rows);
      }

      if (req.method === "POST") {
        if (!activeTeacher || json.teacher_id !== me.id) return send(403, { code: "42501", message: "not allowed" });
        const now = new Date().toISOString();
        const row = {
          id: randomUUID(), teacher_id: me.id, title: json.title, summary: json.summary ?? "",
          topic: json.topic, code: json.code, program_input: json.program_input ?? "",
          checkpoints: json.checkpoints ?? [], created_at: now, updated_at: now,
        };
        teacherLessons.set(row.id, row);
        return respond([row], 201);
      }

      if (req.method === "PATCH") {
        if (!activeTeacher) return send(403, { code: "42501", message: "not allowed" });
        const row = idEq ? teacherLessons.get(idEq) : null;
        if (!row || row.teacher_id !== me.id) return respond([]);
        const allowed = ["title", "summary", "topic", "code", "program_input", "checkpoints"];
        if (Object.keys(json).some((key) => !allowed.includes(key))) return send(401, { code: "42501", message: "column update not allowed" });
        Object.assign(row, json, { updated_at: new Date().toISOString() });
        return respond([row]);
      }

      if (req.method === "DELETE") {
        if (!activeTeacher) return send(403, { code: "42501", message: "not allowed" });
        const row = idEq ? teacherLessons.get(idEq) : null;
        if (!row || row.teacher_id !== me.id) return respond([]);
        teacherLessons.delete(row.id);
        return respond([row]);
      }
    }
    // ---- Saved programs and lesson progress (20261227092928_lesson_progress_and_saved_programs.sql)
    if (p === "/rest/v1/saved_programs" || p === "/rest/v1/rpc/save_program" || p === "/rest/v1/rpc/delete_program") {
      if (programsDown) return send(503, { message: "temporarily unavailable" });
      const profile = me && profiles.get(me.id);
      if (!profile || profile.disabled || (profile.role !== "student" && !aal2)) return send(403, { code: "42501", message: "not allowed" });
      const own = savedPrograms.get(me.id) ?? new Map();
      savedPrograms.set(me.id, own);
      if (p.endsWith("/saved_programs")) return send(200, [...own.values()]);
      if (p.endsWith("/delete_program")) { own.delete(json.p_id); return send(204); }
      const held = own.get(json.p_id);
      if (held && held.version !== json.p_version) return send(200, null);
      if (!held && own.size >= 100) return send(400, { code: "HH020", message: "no room for more saved programs" });
      const row = { id: json.p_id, title: json.p_title, code: json.p_code, version: (held?.version ?? 0) + 1 };
      own.set(row.id, row);
      return send(200, row.version);
    }
    // ---- Classrooms, join requests and per-classroom sharing (see 20261210190000_classroom_governance.sql)
    const rpc = (name) => p === `/rest/v1/rpc/${name}` && req.method === "POST";
    const activeClassroomCount = (studentId) => memberships.filter((m) => m.student_id === studentId && !classrooms.get(m.classroom_id)?.archived_at).length;
    const attemptFor = (classroomId, studentId) => {
      const key = classroomId + ":" + studentId;
      if (!joinAttempts.has(key)) joinAttempts.set(key, { count: 0, rejectedAt: null });
      return joinAttempts.get(key);
    };
    const eqParam = (name) => url.searchParams.get(name)?.replace(/^eq\./, "");
    const pick = (rows) => {
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
      return rows.map((row) => cols[0] === "*" ? row : Object.fromEntries(cols.map((c) => [c, row[c]])));
    };
    const expiry = (days) => {
      if (days === null || days === undefined || days === 0) return null;
      if (![1, 7, 14, 30].includes(days)) return undefined;
      return new Date(Date.now() + days * 86400000).toISOString();
    };
    if (rpc("teacher_classrooms_overview")) {
      if (!isTeacher) return rpcError(403, "42501", "not allowed");
      return send(200, [...classrooms.values()].filter((c) => c.teacher_id === me.id)
        .sort((a, b) => Number(Boolean(a.archived_at)) - Number(Boolean(b.archived_at)) || a.created_at.localeCompare(b.created_at))
        .map((c) => ({ classroom_id: c.id, name: c.name, join_code: c.join_code, join_code_expires_at: c.join_code_expires_at,
          archived_at: c.archived_at, created_at: c.created_at,
          member_count: memberships.filter((m) => m.classroom_id === c.id).length,
          pending_count: joinRequests.filter((r) => r.classroom_id === c.id).length })));
    }
    if (rpc("create_teacher_classroom")) {
      if (!isTeacher) return rpcError(403, "42501", "not allowed");
      const name = String(json.p_name ?? "").replace(/\s+/g, " ").trim();
      const expiresAt = expiry(json.p_expiry_days);
      if (name.length < 2 || name.length > 80 || expiresAt === undefined) return rpcError(400, "22023", "invalid input");
      if ([...classrooms.values()].filter((c) => c.teacher_id === me.id).length >= 5) return rpcError(400, "23514", "limit"); // archived count too
      const row = newClassroom(me.id, name, expiresAt);
      audit(me.id, "classroom.created", "classroom", row.id, { name });
      return send(200, row.id);
    }
    if (rpc("delete_teacher_classroom")) {
      const c = myClassroom(json.p_classroom_id);
      if (!c) return rpcError(404, "P0002", "classroom not found");
      if (String(json.p_confirm_name ?? "").trim() !== c.name) return rpcError(400, "22023", "type the classroom name to confirm");
      classrooms.delete(c.id);
      for (const list of [memberships, joinRequests, lessonShares, materialShares]) {
        for (let i = list.length - 1; i >= 0; i--) if (list[i].classroom_id === c.id) list.splice(i, 1);
      }
      audit(me.id, "classroom.deleted", "classroom", c.id, { name: c.name });
      return send(204);
    }
    if (rpc("rename_teacher_classroom")) {
      const c = myClassroom(json.p_classroom_id);
      if (!c) return rpcError(404, "P0002", "classroom not found");
      const name = String(json.p_name ?? "").replace(/\s+/g, " ").trim();
      if (name.length < 2 || name.length > 80) return rpcError(400, "22023", "invalid input");
      audit(me.id, "classroom.renamed", "classroom", c.id, { from: c.name, to: name });
      c.name = name;
      return send(204);
    }
    if (rpc("rotate_teacher_classroom_code")) {
      const c = myClassroom(json.p_classroom_id);
      if (!c) return rpcError(404, "P0002", "classroom not found");
      if (c.archived_at) return rpcError(400, "55000", "archived");
      const expiresAt = expiry(json.p_expiry_days);
      if (expiresAt === undefined) return rpcError(400, "22023", "invalid input");
      c.join_code = joinCode();
      c.join_code_expires_at = expiresAt;
      audit(me.id, "classroom.code_rotated", "classroom", c.id, { expires_at: expiresAt });
      return send(200, c.join_code);
    }
    if (rpc("set_teacher_classroom_archived")) {
      const c = myClassroom(json.p_classroom_id);
      if (!c) return rpcError(404, "P0002", "classroom not found");
      if (json.p_archived && !c.archived_at) {
        for (let i = joinRequests.length - 1; i >= 0; i--) if (joinRequests[i].classroom_id === c.id) joinRequests.splice(i, 1);
        c.archived_at = new Date().toISOString();
        audit(me.id, "classroom.archived", "classroom", c.id, { name: c.name });
      } else if (!json.p_archived && c.archived_at) {
        c.archived_at = null;
        audit(me.id, "classroom.restored", "classroom", c.id, { name: c.name });
      }
      return send(204);
    }
    if (rpc("teacher_pending_join_requests") || rpc("teacher_classroom_rosters")) {
      if (!isTeacher) return rpcError(403, "42501", "not allowed");
      const pending = rpc("teacher_pending_join_requests");
      return send(200, (pending ? joinRequests : memberships)
        .filter((r) => classrooms.get(r.classroom_id)?.teacher_id === me.id)
        .map((r) => ({ classroom_id: r.classroom_id, student_id: r.student_id, full_name: profiles.get(r.student_id)?.full_name,
          university: profiles.get(r.student_id)?.university, ...(pending ? { requested_at: r.requested_at } : { joined_at: r.joined_at }) })));
    }
    if (rpc("decide_classroom_join_request")) {
      const c = myClassroom(json.p_classroom_id);
      if (!c) return rpcError(404, "P0002", "classroom not found");
      if (json.p_approve && c.archived_at) return rpcError(400, "55000", "archived");
      const index = joinRequests.findIndex((r) => r.classroom_id === c.id && r.student_id === json.p_student_id);
      if (index < 0) return rpcError(404, "P0002", "join request not found");
      if (json.p_approve && memberships.filter((m) => m.classroom_id === c.id).length >= 70) return rpcError(400, "HH010", "this classroom is full");
      if (json.p_approve && activeClassroomCount(json.p_student_id) >= 3) return rpcError(400, "HH011", "that student is already in 3 classrooms");
      joinRequests.splice(index, 1);
      if (json.p_approve) {
        memberships.push({ classroom_id: c.id, student_id: json.p_student_id, joined_at: new Date().toISOString() });
        attemptFor(c.id, json.p_student_id).rejectedAt = null;
      } else attemptFor(c.id, json.p_student_id).rejectedAt = Date.now();
      audit(me.id, json.p_approve ? "classroom.join_approved" : "classroom.join_rejected", "classroom", c.id, { student_id: json.p_student_id });
      return send(204);
    }
    if (rpc("set_classroom_lesson_share") || rpc("set_classroom_material_share")) {
      const lesson = rpc("set_classroom_lesson_share");
      const c = myClassroom(json.p_classroom_id);
      if (!c) return rpcError(404, "P0002", "classroom not found");
      if (c.archived_at) return rpcError(400, "55000", "archived");
      const itemId = lesson ? json.p_lesson_id : json.p_material_id;
      const item = (lesson ? teacherLessons : teacherMaterials).get(itemId);
      if (!item || item.teacher_id !== me.id) return rpcError(404, "P0002", "not found");
      const list = lesson ? lessonShares : materialShares;
      const key = lesson ? "lesson_id" : "material_id";
      const at = list.findIndex((x) => x.classroom_id === c.id && x[key] === itemId);
      if (json.p_shared && at < 0) list.push({ classroom_id: c.id, [key]: itemId, shared_at: new Date().toISOString() });
      if (!json.p_shared && at >= 0) list.splice(at, 1);
      refreshShared();
      audit(me.id, `${lesson ? "lesson" : "material"}.${json.p_shared ? "shared" : "unshared"}`, lesson ? "lesson" : "material", itemId, { classroom_id: c.id });
      return send(204);
    }
    if ((p === "/rest/v1/teacher_classroom_lesson_shares" || p === "/rest/v1/teacher_classroom_material_shares") && req.method === "GET") {
      if (!me) return rpcError(401, "42501", "permission denied");
      const list = p.endsWith("lesson_shares") ? lessonShares : materialShares;
      let rows = list.filter((x) => myClassroom(x.classroom_id) || studentIn(x.classroom_id));
      const classroomId = eqParam("classroom_id");
      if (classroomId) rows = rows.filter((x) => x.classroom_id === classroomId);
      return send(200, pick(rows));
    }
    if (rpc("record_lesson_progress")) {
      if (!isStudent) return rpcError(403, "42501", "only active students may do this");
      if (!lessonShares.some((x) => x.lesson_id === json.p_lesson_id && studentIn(x.classroom_id))) return rpcError(404, "P0002", "lesson not found");
      const now = new Date().toISOString();
      const row = lessonProgress.find((x) => x.lesson_id === json.p_lesson_id && x.student_id === me.id);
      if (!row) lessonProgress.push({ lesson_id: json.p_lesson_id, student_id: me.id, opened_at: now, finished_at: json.p_finished ? now : null });
      else if (json.p_finished) row.finished_at ??= now;
      return send(204);
    }
    if (p === "/rest/v1/lesson_progress") return send(200, pick(lessonProgress.filter((x) => x.student_id === me?.id)));
    if (rpc("classroom_lesson_progress")) {
      if (!isTeacher) return rpcError(403, "42501", "not allowed");
      return send(200, lessonProgress.filter((x) => myClassroom(json.p_classroom_id)
        && memberships.some((m) => m.classroom_id === json.p_classroom_id && m.student_id === x.student_id)
        && lessonShares.some((s) => s.classroom_id === json.p_classroom_id && s.lesson_id === x.lesson_id)));
    }
    if (rpc("join_teacher_classroom")) {
      if (!isStudent) return rpcError(403, "42501", "only active students may join a classroom");
      const code = String(json.p_join_code ?? "").toUpperCase();
      if (!/^[A-F0-9]{10}$/.test(code)) return rpcError(400, "22023", "invalid classroom code");
      const c = [...classrooms.values()].find((x) => x.join_code === code && !x.archived_at && teacherActive(x.teacher_id)
        && (!x.join_code_expires_at || x.join_code_expires_at > new Date().toISOString()));
      if (!c) return rpcError(404, "P0002", "classroom code not found or expired");
      if (!memberships.some((m) => m.classroom_id === c.id && m.student_id === me.id)
        && !joinRequests.some((r) => r.classroom_id === c.id && r.student_id === me.id)) {
        if (activeClassroomCount(me.id) >= 3) return rpcError(400, "HH011", "a student can be in at most 3 classrooms at a time");
        if (memberships.filter((m) => m.classroom_id === c.id).length >= 70) return rpcError(400, "HH010", "this classroom is full");
        const attempt = attemptFor(c.id, me.id);
        if (attempt.count >= 10) return rpcError(400, "HH012", "no join requests left for this classroom");
        if (attempt.rejectedAt && Date.now() - attempt.rejectedAt < 10 * 3600_000) {
          return send(400, { code: "HH013", message: "wait before asking this classroom again", hint: new Date(attempt.rejectedAt + 10 * 3600_000).toISOString() });
        }
        attempt.count += 1;
        joinRequests.push({ classroom_id: c.id, student_id: me.id, requested_at: new Date().toISOString() });
        audit(me.id, "classroom.join_requested", "classroom", c.id, { student_id: me.id });
      }
      return send(200, c.id);
    }
    if (rpc("student_teacher_classrooms") || rpc("student_pending_join_requests")) {
      if (!isStudent) return rpcError(403, "42501", "not allowed");
      const pending = rpc("student_pending_join_requests");
      return send(200, (pending ? joinRequests : memberships)
        .filter((r) => r.student_id === me.id && (pending || teacherActive(classrooms.get(r.classroom_id)?.teacher_id)))
        .map((r) => {
          const c = classrooms.get(r.classroom_id);
          const t = profiles.get(c.teacher_id);
          return pending
            ? { classroom_id: c.id, classroom_name: c.name, teacher_name: t?.full_name, teacher_university: t?.university, requested_at: r.requested_at }
            : { classroom_id: c.id, classroom_name: c.name, teacher_id: c.teacher_id, teacher_name: t?.full_name, teacher_university: t?.university, joined_at: r.joined_at, archived_at: c.archived_at };
        }));
    }
    if (rpc("student_rejected_join_requests")) {
      if (!isStudent) return rpcError(403, "42501", "not allowed");
      return send(200, [...classrooms.values()].flatMap((c) => {
        const attempt = joinAttempts.get(c.id + ":" + me.id);
        const here = (r) => r.student_id === me.id && r.classroom_id === c.id;
        if (!attempt?.rejectedAt || c.archived_at || memberships.some(here) || joinRequests.some(here)) return [];
        const t = profiles.get(c.teacher_id);
        const retry = attempt.rejectedAt + 10 * 3600_000;
        return [{ classroom_id: c.id, classroom_name: c.name, teacher_name: t?.full_name, teacher_university: t?.university,
          rejected_at: new Date(attempt.rejectedAt).toISOString(), requests_left: 10 - attempt.count, retry_after: retry > Date.now() ? new Date(retry).toISOString() : null }];
      }));
    }
    if (p === "/rest/v1/teacher_classroom_memberships") {
      if (!me) return rpcError(401, "42501", "permission denied");
      const classroomId = eqParam("classroom_id");
      const studentId = eqParam("student_id");
      const visible = memberships.filter((m) => (myClassroom(m.classroom_id) || (isStudent && m.student_id === me.id))
        && (!classroomId || m.classroom_id === classroomId) && (!studentId || m.student_id === studentId));
      if (req.method === "DELETE") {
        // Teachers remove their students; students remove only themselves.
        const removable = visible.filter((m) => myClassroom(m.classroom_id) || isStudent);
        for (const m of removable) {
          memberships.splice(memberships.indexOf(m), 1);
          audit(me.id, isStudent ? "classroom.member_left" : "classroom.member_removed", "classroom", m.classroom_id, { student_id: m.student_id });
        }
        return send(200, pick(removable));
      }
      return send(200, pick(visible));
    }
    if (p === "/rest/v1/teacher_classroom_join_requests" && req.method === "DELETE") {
      if (!isStudent) return rpcError(403, "42501", "permission denied");
      const classroomId = eqParam("classroom_id");
      for (let i = joinRequests.length - 1; i >= 0; i--) {
        if (joinRequests[i].student_id === me.id && joinRequests[i].classroom_id === classroomId) {
          joinRequests.splice(i, 1);
          audit(me.id, "classroom.join_cancelled", "classroom", classroomId, { student_id: me.id });
        }
      }
      return send(204);
    }
    if (rpc("admin_audit_log")) {
      if (!isAdmin) return rpcError(403, "42501", "not allowed");
      const before = json.p_before;
      return send(200, auditLog.filter((e) => !before || e.occurred_at < before)
        .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).slice(0, Math.min(json.p_limit ?? 100, 200))
        .map((e) => {
          const actor = e.actor_id ? profiles.get(e.actor_id) : null;
          const label = e.target_type === "account" ? profiles.get(e.target_id)?.email ?? e.details.email
            : e.target_type === "classroom" ? classrooms.get(e.target_id)?.name
            : (teacherLessons.get(e.target_id) ?? teacherMaterials.get(e.target_id))?.title;
          return { ...e, actor_name: actor?.full_name ?? null, actor_email: actor?.email ?? null, actor_role: actor?.role ?? "system", target_label: label ?? null };
        }));
    }

    if (p === "/rest/v1/universities" && req.method === "GET") {
      const cols = (url.searchParams.get("select") ?? "id,name,aliases").split(",").map((c) => c.trim());
      const rows = [...universities].sort((a, b) => a.name.localeCompare(b.name)).map((u) => Object.fromEntries(cols.map((c) => [c, u[c]])));
      return send(200, rows);
    }
    if (p === "/rest/v1/rpc/admin_merge_university") {
      if (!isAdmin) return send(403, { code: "42501", message: "not allowed" });
      const k = uniKey(json.spelling);
      if (!k) return send(400, { code: "22023", message: "bad spelling" });
      if (!universities.some((u) => u.id === json.target)) return send(404, { code: "P0002", message: "no such university" });
      adminKeys.set(k, json.target);
      rebuildKeys();
      for (const r of profiles.values()) if (r.university_id == null && uniKey(r.university) === k) resolve(r);
      return send(204);
    }
    if (p === "/rest/v1/rpc/admin_add_university") {
      if (!isAdmin) return send(403, { code: "42501", message: "not allowed" });
      const name = String(json.name ?? "").replace(/\s+/g, " ").trim();
      if (name.length < 2 || name.length > 120) return send(400, { code: "22023", message: "bad university name" });
      if (universities.some((u) => uniKey(u.name) === uniKey(name))) return send(409, { code: "23505", message: "that university is already listed" });
      const id = Math.max(...universities.map((u) => u.id)) + 1;
      universities.push({ id, name, aliases: [] });
      if (uniKey(json.spelling)) adminKeys.set(uniKey(json.spelling), id);
      rebuildKeys();
      rematch();
      return send(200, id);
    }
    // Client-facing RPC access is deliberately denied: callers must use the signed Edge Function.
    if (p === "/rest/v1/rpc/rate_limit_hit") {
      return send(403, { code: "42501", message: "rate-limit RPC is server-only" });
    }
    // ---- Two-factor recovery (20261225162211_security_cleanup.sql)
    const recoveryHash = (code) => createHash("sha256").update(String(code ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase()).digest("hex");
    if (p === "/rest/v1/rpc/replace_mfa_recovery_codes") {
      if (!isAdmin) return send(403, { code: "42501", message: "not allowed" });
      const codes = json.p_codes;
      if (!Array.isArray(codes) || codes.length !== 10 || !codes.every((c) => /^[A-HJ-NP-Z2-9]{10}$/.test(c))) return send(400, { code: "22023", message: "bad codes" });
      recoveryCodes.set(me.id, new Set(codes.map(recoveryHash)));
      audit(me.id, "mfa.recovery_codes_created", "user", me.id);
      return send(204);
    }
    if (p === "/rest/v1/rpc/mfa_recovery_codes_left") {
      if (!isAdmin) return send(403, { code: "42501", message: "not allowed" });
      return send(200, recoveryCodes.get(me.id)?.size ?? 0);
    }
    if (p === "/rest/v1/rpc/use_mfa_recovery_code") {
      const row = me && profiles.get(me.id);
      if (!row || row.role !== "admin" || row.disabled) return send(403, { code: "42501", message: "not allowed" });
      const set = recoveryCodes.get(me.id);
      const hash = recoveryHash(json.p_code);
      if (!set?.has(hash)) return send(200, false);
      recoveryCodes.delete(me.id);
      me.factors = [];
      me.sessionAal = undefined;
      audit(me.id, "mfa.recovery_code_used", "user", me.id);
      return send(200, true);
    }
    if (p === "/rest/v1/rpc/admin_reset_teacher_mfa") {
      if (!isAdmin) return send(403, { code: "42501", message: "not allowed" });
      const target = users.get(json.p_teacher);
      if (!target || profiles.get(target.id)?.role !== "teacher") return send(404, { code: "P0002", message: "no such teacher" });
      target.factors = [];
      target.sessionAal = undefined;
      for (const [token, r] of refresh) if (r.id === target.id) refresh.delete(token);
      audit(me.id, "teacher.mfa_reset", "user", target.id);
      return send(204);
    }
    if (p === "/rest/v1/rpc/admin_set_disabled") {
      if (!isAdmin) return send(403, { code: "42501", message: "not allowed" });
      const row = profiles.get(json.target);
      if (!row) return send(404, { code: "P0002", message: "no such user" });
      if (row.disabled !== json.value) audit(me.id, json.value ? "account.disabled" : "account.enabled", "account", row.id, { email: row.email });
      row.disabled = json.value;
      // Like the real function: no Auth ban; disabling deletes the account's sessions.
      if (json.value) for (const [token, r] of refresh) if (r.id === json.target) refresh.delete(token);
      return send(204);
    }
    if (p === "/rest/v1/rpc/admin_delete_user") {
      if (!isAdmin) return send(403, { code: "42501", message: "not allowed" });
      if (json.target === me.id) return send(400, { code: "22023", message: "admins cannot delete themselves" });
      if (!profiles.has(json.target)) return send(404, { code: "P0002", message: "no such user" });
      // Deleting the user cascades: the profile goes, and so do that user's sessions.
      users.delete(json.target);
      profiles.delete(json.target);
      for (const [token, r] of refresh) if (r.id === json.target) refresh.delete(token);
      return send(204);
    }
    if (p === "/rest/v1/rpc/admin_stats") {
      if (!isAdmin) return send(403, { code: "42501", message: "not allowed" });
      const all = [...profiles.values()];
      const by = new Map();
      const review = new Map();
      const byRole = new Map();
      for (const r of all) {
        byRole.set(r.role, (byRole.get(r.role) ?? 0) + 1);
        const g = r.university_id != null ? `id:${r.university_id}` : `k:${uniKey(r.university)}`;
        const e = by.get(g) ?? { university: r.university, count: 0, listed: r.university_id != null };
        e.count += 1;
        by.set(g, e);
        if (r.university_id == null) {
          const v = review.get(uniKey(r.university)) ?? { spelling: r.university, count: 0 };
          v.count += 1;
          review.set(uniKey(r.university), v);
        }
      }
      return send(200, {
        users: all.length, disabled: all.filter((r) => r.disabled).length, last_7_days: all.length,
        signups_by_day: [{ day: new Date().toISOString().slice(0, 10), count: all.length }],
        by_university: [...by.values()].sort((a, b) => b.count - a.count || a.university.localeCompare(b.university)),
        by_role: [...byRole.entries()].map(([role, count]) => ({ role, count })),
        to_review: [...review.values()].sort((a, b) => b.count - a.count || a.spelling.localeCompare(b.spelling)),
      });
    }
    return fail(404, "not_found", `fake supabase has no ${req.method} ${p}`);
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const origin = `http://127.0.0.1:${server.address().port}`;
      resolve({
        origin,
        addUser: (u) => fetch(`${origin}/__test/users`, { method: "POST", body: JSON.stringify(u) }).then((r) => r.json()),
        profilesDown: (down) => fetch(`${origin}/__test/profiles-down`, { method: "POST", body: JSON.stringify({ down }) }),
        state: () => fetch(`${origin}/__test/state`).then((r) => r.json()),
        confirm: (email) => fetch(`${origin}/__test/confirm`, { method: "POST", body: JSON.stringify({ email }) }),
        linkCode: (email) => fetch(`${origin}/__test/link?email=${encodeURIComponent(email)}`).then((r) => r.json()).then((j) => j.code),
        requireCaptcha: (on) => fetch(`${origin}/__test/captcha?on=${on ? 1 : 0}`, { method: "POST" }),
        resetPrograms: () => fetch(`${origin}/__test/programs-reset`, { method: "POST" }),
        programsDown: (down) => fetch(`${origin}/__test/programs-down`, { method: "POST", body: JSON.stringify({ down }) }),
        programs: (email) => fetch(`${origin}/__test/programs?email=${encodeURIComponent(email)}`).then((r) => r.json()),
        resetLimits: () => fetch(`${origin}/__test/reset`, { method: "POST" }),
        addLesson: (lesson) => fetch(`${origin}/__test/lesson`, { method: "POST", body: JSON.stringify(lesson) }).then((r) => r.json()),
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

export const hash = (s) => createHash("sha256").update(s).digest("hex");
