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
  const teacherMaterials = new Map(); // private teacher-owned files; storage operations are covered by disposable DB tests
  const refresh = new Map(); // refresh token -> { id, aal }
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
  const session = (u, aal = "aal1") => {
    const now = Math.floor(Date.now() / 1000);
    const access = sign({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", app_metadata: u.app_metadata, aal, amr: [{ method: aal === "aal2" ? "totp" : "password", timestamp: now }], session_id: randomUUID(), iat: now, exp: now + 3600 });
    const rt = randomBytes(16).toString("hex");
    refresh.set(rt, { id: u.id, aal });
    return { access_token: access, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: rt, user: userJson(u) };
  };
  const addUser = ({ email, password, fullName, university, role = "student", confirmed = true, mustChangePassword = false }) => {
    const id = randomUUID();
    const u = { id, email: email.toLowerCase(), password, meta: { full_name: fullName, university }, app_metadata: mustChangePassword ? { must_change_password: true } : {}, confirmed, factors: [], created_at: new Date().toISOString() };
    users.set(id, u);
    profiles.set(id, resolve({ id, full_name: fullName, university, email: u.email, role, disabled: false, created_at: u.created_at }));
    if (role === "teacher") workspaces.set(id, { id: randomUUID(), teacher_id: id, created_at: u.created_at });
    return u;
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    let body = "";
    for await (const chunk of req) body += chunk;
    const json = body ? JSON.parse(body) : {};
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
    if (p === "/__test/state") return send(200, { users: [...users.values()].map((u) => ({ email: u.email, confirmed: u.confirmed, factors: u.factors })), profiles: [...profiles.values()], log });
    if (p === "/__test/confirm" && req.method === "POST") {
      const u = [...users.values()].find((x) => x.email === json.email);
      if (u) u.confirmed = true;
      return send(200, {});
    }

    if (p === "/__test/link") {
      const hit = [...codes.entries()].reverse().find(([, v]) => v.email === url.searchParams.get("email"));
      return send(200, { code: hit?.[0] ?? null });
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
      return send(200, session(users.get(c.id)));
    }
    if (p === "/auth/v1/signup" && req.method === "POST") {
      const existing = [...users.values()].find((x) => x.email === String(json.email).toLowerCase());
      if (existing) return send(200, { ...userJson(existing), identities: [] }); // no enumeration
      const u = addUser({ email: json.email, password: json.password, fullName: json.data?.full_name, university: json.data?.university, confirmed: false });
      return send(200, userJson(u));
    }
    if (p === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      const u = [...users.values()].find((x) => x.email === String(json.email).toLowerCase());
      if (!u || u.password !== json.password) return fail(400, "invalid_credentials", "Invalid login credentials");
      if (!u.confirmed) return fail(400, "email_not_confirmed", "Email not confirmed");
      if (u.banned) return fail(400, "user_banned", "User is banned");
      return send(200, session(u));
    }
    if (p === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
      const r = refresh.get(json.refresh_token);
      const u = r && users.get(r.id);
      if (!u || u.banned) return fail(400, "refresh_token_not_found", "Invalid Refresh Token");
      refresh.delete(json.refresh_token);
      return send(200, session(u, r.aal));
    }
    if (p === "/auth/v1/user" && req.method === "GET") return me ? send(200, userJson(me)) : fail(401, "bad_jwt", "invalid JWT");
    if (p === "/auth/v1/user" && req.method === "PUT") {
      if (!me) return fail(401, "bad_jwt", "invalid JWT");
      if (me.factors.some((f) => f.status === "verified") && bearer.aal !== "aal2") return fail(401, "insufficient_aal", "AAL2 required");
      if (json.password) me.password = json.password;
      return send(200, userJson(me));
    }
    if (p === "/auth/v1/logout") return send(204);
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
        return send(200, session(me, "aal2"));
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
      const expected = createHmac("sha256", FAKE_RATE_LIMIT_SECRET).update(\`${timestamp}.${body}\`).digest();
      const supplied = Buffer.from(signature, "hex");
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        return send(401, { allowed: false });
      }
      const policies = {
        signupIp: [5, 3600], loginIp: [20, 600], loginEmail: [8, 600], mfaUser: [10, 600],
        passwordUser: [5, 600], resetIp: [5, 3600], resetEmail: [3, 3600],
        teacherPasswordChange: [5, 3600], adminDelete: [10, 600], adminCreateTeacher: [5, 3600],
        teacherCreateLesson: [20, 3600], teacherWriteLesson: [60, 3600], teacherDeleteLesson: [10, 3600],
        teacherRotateClassroomCode: [5, 3600], teacherShareLesson: [30, 3600], studentJoinClassroom: [10, 3600],
        teacherUploadMaterial: [20, 3600], teacherDeleteMaterial: [10, 3600], teacherShareMaterial: [30, 3600],
        teacherRemoveClassroomMember: [20, 3600],
      };
      const keys = Object.keys(json).sort().join(",");
      const policy = typeof json.rule === "string" ? policies[json.rule] : undefined;
      if (
        keys !== "key,max,rule,seconds" ||
        !policy ||
        typeof json.key !== "string" ||
        !/^[0-9a-f]{64}$/.test(json.key) ||
        json.max !== policy[0] ||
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
    const isAdmin = me && profiles.get(me.id)?.role === "admin" && !profiles.get(me.id)?.disabled;
    if (p === "/functions/v1/admin-create-teacher-v2" && req.method === "POST") {
      if (!isAdmin) return send(403, { ok: false, code: "forbidden" });
      const email = String(json.email ?? "").toLowerCase();
      if ([...users.values()].some((u) => u.email === email)) return send(409, { ok: false, code: "email_exists" });
      if (!json.password || String(json.password).length < 10) return send(400, { ok: false, code: "weak_password" });
      addUser({ email, password: json.password, fullName: json.fullName, university: json.university, role: "teacher", confirmed: true, mustChangePassword: true });
      return send(200, { ok: true });
    }
    if (p === "/functions/v1/admin-delete-teacher" && req.method === "POST") {
      if (!isAdmin) return send(403, { ok: false, code: "forbidden" });
      const targetId = json.targetId;
      const target = profiles.get(targetId);
      if (!target || target.role !== "teacher") return send(404, { ok: false, code: "teacher_not_found" });
      if (String(json.confirmEmail ?? "").toLowerCase() !== target.email.toLowerCase()) return send(400, { ok: false, code: "email_mismatch" });
      target.disabled = true;
      users.delete(targetId);
      profiles.delete(targetId);
      workspaces.delete(targetId);
      for (const [id, row] of teacherLessons) if (row.teacher_id === targetId) teacherLessons.delete(id);
      for (const [id, row] of teacherMaterials) if (row.teacher_id === targetId) teacherMaterials.delete(id);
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
          const bad = Object.keys(json).filter((k) => !["full_name", "university"].includes(k));
          if (bad.length) return send(401, { code: "42501", message: "permission denied for table profiles" });
          Object.assign(row, json);
          if ("university" in json) resolve(row);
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
        isAdmin || (row.teacher_id === me.id && own?.role === "teacher" && !own.disabled && me.app_metadata?.must_change_password !== true)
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
    if (p === "/rest/v1/teacher_materials" && req.method === "GET") {
      if (!me) return send(401, { code: "42501", message: "permission denied for table teacher_materials" });
      const profile = profiles.get(me.id);
      const activeTeacher = profile?.role === "teacher" && !profile.disabled && me.app_metadata?.must_change_password !== true;
      let rows = activeTeacher ? [...teacherMaterials.values()].filter((row) => row.teacher_id === me.id) : [];
      if (url.searchParams.get("order") === "created_at.desc") rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
      return send(200, rows.map((row) => cols[0] === "*" ? row : Object.fromEntries(cols.map((c) => [c, row[c]]))));
    }
    if (p === "/rest/v1/teacher_lessons") {
      if (!me) return send(401, { code: "42501", message: "permission denied for table teacher_lessons" });
      const profile = profiles.get(me.id);
      const activeTeacher = profile?.role === "teacher" && !profile.disabled && me.app_metadata?.must_change_password !== true;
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
        let rows = activeTeacher ? [...teacherLessons.values()].filter((row) => row.teacher_id === me.id) : [];
        if (idEq) rows = rows.filter((row) => row.id === idEq);
        if (url.searchParams.get("order") === "updated_at.desc") rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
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
    if (p === "/rest/v1/rpc/admin_set_disabled") {
      if (!isAdmin) return send(403, { code: "42501", message: "not allowed" });
      const row = profiles.get(json.target);
      if (!row) return send(404, { code: "P0002", message: "no such user" });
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
      for (const r of all) {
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
        state: () => fetch(`${origin}/__test/state`).then((r) => r.json()),
        confirm: (email) => fetch(`${origin}/__test/confirm`, { method: "POST", body: JSON.stringify({ email }) }),
        linkCode: (email) => fetch(`${origin}/__test/link?email=${encodeURIComponent(email)}`).then((r) => r.json()).then((j) => j.code),
        resetLimits: () => fetch(`${origin}/__test/reset`, { method: "POST" }),
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

export const hash = (s) => createHash("sha256").update(s).digest("hex");
