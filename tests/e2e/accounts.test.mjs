// Accounts: sign-up, login, the login gate, MFA, the admin page, and the security rules
// around them, through the real Next.js server (Supabase is replaced by a local fake).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, STUDENT, setupBrowser } from "./harness.mjs";
import { totp } from "./fake-supabase.mjs";
import { learnHref } from "./share-code.mjs";

const env = setupBrowser({ loggedIn: false });
const origin = () => env.origin();

/** A fresh, separate browser profile: its own cookies and storage. */
async function freshPage(path = "/") {
  const context = await env.browser().createBrowserContext();
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.close = ((orig) => async () => { await orig.call(page); await context.close(); })(page.close);
  await page.goto(origin() + path, { waitUntil: "load" });
  return page;
}

async function submitLogin(page, who, next) {
  await page.goto(origin() + (next ? `/login?next=${encodeURIComponent(next)}` : "/login"), { waitUntil: "load" });
  await page.type("#f-email", who.email);
  await page.type("#f-password", who.password);
  // Either the server sends us on to another page, or the form shows a message.
  await page.click("[data-login-form] button[type=submit]");
  await page.waitForFunction(() => location.pathname !== "/login" || document.querySelector("[data-banner='error'], [data-disabled-notice]"), { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 150));
}

const path = (page) => new URL(page.url()).pathname + new URL(page.url()).search;

/** Opens the profile icon's menu in the header. */
async function openMenu(page) {
  await page.click("[data-profile-button]");
  await page.waitForSelector("[role=menu]");
}
async function logOut(page) {
  await openMenu(page);
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[role=menu] [data-logout]")]);
}

test("without an account, Learn, the editor and the account page send you to log in; the rest stay open", async () => {
  const page = await freshPage();
  for (const p of ["/learn", "/editor", "/account", "/change-password", learnHref("lesson", "bubble-sort")]) {
    await page.goto(origin() + p, { waitUntil: "load" });
    assert.equal(new URL(page.url()).pathname, "/login", p);
    assert.equal(new URL(page.url()).searchParams.get("next"), p, p);
  }
  for (const p of ["/", "/faq", "/about", "/privacy", "/supported"]) {
    const res = await page.goto(origin() + p, { waitUntil: "load" });
    assert.equal(res.status(), 200, p);
    assert.equal(new URL(page.url()).pathname, p, p);
  }
  assert.ok(await page.$("[data-login-link]") && await page.$("[data-signup-link]"));
  await page.close();
});

test("sign-up checks every field on the server, then asks you to confirm your email before you can log in", async () => {
  const page = await freshPage("/signup");
  await page.type("#f-fullName", "<script>x</script>");
  await page.type("#f-email", "not-an-email");
  await page.type("#f-password", "short");
  await page.type("#f-confirm", "different");
  await page.click("[data-signup-next]");
  await page.waitForSelector("[data-field-error='password']");
  const errors = await page.$eval("body", () => [...document.querySelectorAll("[data-field-error]")].map((el) => el.dataset.fieldError).sort());
  assert.deepEqual(errors, ["confirm", "email", "fullName", "password"]);
  assert.equal(await page.$("[data-signup-step='2'][aria-hidden='false']"), null, "invalid first-step data cannot advance");
  assert.equal(await page.$eval("#f-fullName", (i) => i.value), "<script>x</script>", "what you typed is kept, as text");
  assert.equal((await env.supabase().state()).users.length, 2, "nothing reached Supabase");

  // The second step is checked again on the server; country and institution are mandatory.
  await page.goto(origin() + "/signup", { waitUntil: "load" });
  for (const [id, value] of [["fullName", "No Country Student"], ["email", "no.country@heaphop.test"], ["password", "Fresh-Heap-91"], ["confirm", "Fresh-Heap-91"]]) {
    await page.type(`#f-${id}`, value);
  }
  await page.click("[data-signup-next]");
  await page.waitForSelector("[data-signup-step='2'][aria-hidden='false']");
  await page.click("[data-signup-form] button[type=submit]");
  await page.waitForSelector("[data-field-error='countryCode']");
  assert.ok(await page.$("[data-field-error='university']"), "the institution is mandatory too");
  // A refusal keeps what was typed: only the university is missing now, and nothing is retyped.
  await page.select("#f-countryCode", "PK");
  await page.click("[data-signup-form] button[type=submit]");
  await page.waitForFunction(() => !document.querySelector("[data-field-error='countryCode']") && document.querySelector("[data-field-error='university']"));
  assert.deepEqual(await page.evaluate(() => ["f-password", "f-confirm", "f-countryCode"].map((id) => document.getElementById(id).value)),
    ["Fresh-Heap-91", "Fresh-Heap-91", "PK"]);
  assert.equal((await env.supabase().state()).users.length, 2, "invalid second-step data never creates an account");

  const who = { email: "new.student@heaphop.test", password: "Fresh-Heap-91", fullName: "Ayesha Siddiqa", countryCode: "PK", university: "NUST" };
  await page.goto(origin() + "/signup", { waitUntil: "load" });
  for (const [id, v] of [["fullName", who.fullName], ["email", who.email], ["password", who.password], ["confirm", who.password]]) await page.type(`#f-${id}`, v);
  await page.keyboard.press("Enter"); // the same as Next
  await page.waitForSelector("[data-signup-step='2'][aria-hidden='false']");
  assert.equal(await page.$("[data-field-error]"), null, "Enter on the first step does not submit the form");
  await page.select("#f-countryCode", who.countryCode);
  await page.type("#f-university", who.university);
  // The open suggestions must not cover the submit button.
  await page.click("[data-signup-form] button[type=submit]");
  await page.waitForSelector("[data-banner='ok']");
  assert.match(await page.$eval("[data-banner='ok']", (e) => e.textContent), /sent a link/);
  assert.equal((await env.supabase().state()).profiles.find((p) => p.email === who.email).country_code, "PK", "the selected country is saved with the profile");
  const state = await env.supabase().state();
  assert.deepEqual(state.profiles.find((p) => p.email === who.email), { ...state.profiles.find((p) => p.email === who.email), full_name: "Ayesha Siddiqa", university: "National University of Sciences & Technology", role: "student" }, "the short form is saved as the listed name");

  await submitLogin(page, who);
  assert.match(await page.$eval("[data-banner='error']", (e) => e.textContent), /Confirm your email/);
  await env.supabase().confirm(who.email);
  await submitLogin(page, who, "/editor");
  assert.equal(new URL(page.url()).pathname, "/editor");
  assert.ok(await page.$("[data-profile-button]"), "signed in: the profile icon shows");
  assert.doesNotMatch(await page.$eval("header", (h) => h.textContent), /Ayesha|Siddiqa|new\.student/, "the header never shows the name or email");
  assert.doesNotMatch(await page.content(), /Ayesha|Siddiqa/, "the name isn't even sent to the page on /editor");
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("account security verifies the current password and revokes other sessions after a change", async () => {
  const who = { email: "settings.security@heaphop.test", password: "Current-Heap-91!", fullName: "Settings Security", university: "Air University" };
  await env.supabase().addUser(who);

  const page = await freshPage();
  await submitLogin(page, who, "/account");
  assert.equal(new URL(page.url()).pathname, "/account");
  assert.equal(await page.$("#f-current"), null, "password inputs aren't permanently exposed on the account screen");
  await page.click("[data-settings-tab='security']");
  assert.equal(await page.$("#f-current"), null, "security overview stays read-first");

  // Keep a second device signed in so the password change has another session to revoke.
  const otherPage = await freshPage();
  await submitLogin(otherPage, who, "/learn");
  assert.equal((await env.supabase().state()).sessions.filter((s) => s.email === who.email).length, 2);

  await page.click("[data-change-password]");
  await page.waitForSelector("[data-dialog='password-dialog']");
  await page.type("#f-current", "Wrong-Current-Password");
  await page.type("#f-password", "Updated-Heap-92!");
  await page.type("#f-confirm", "Updated-Heap-92!");
  await page.click("[data-password-change-form] button[type=submit]");
  await page.waitForSelector("[data-field-error='current']");
  assert.match(await page.$eval("[data-field-error='current']", (e) => e.textContent), /current password is wrong/i);
  assert.equal((await env.supabase().state()).sessions.filter((s) => s.email === who.email).length, 2, "a rejected change does not revoke sessions");

  for (const [id, value] of [["current", who.password], ["password", "Updated-Heap-92!"], ["confirm", "Updated-Heap-92!"]]) {
    await page.$eval(`#f-${id}`, (input) => input.select());
    await page.type(`#f-${id}`, value);
  }
  // The live site checks "I am human" on every password check: without it the message says so, not "wrong password".
  await env.supabase().requireCaptcha(true);
  await page.click("[data-password-change-form] button[type=submit]");
  await page.waitForSelector("[data-password-change-form] [data-banner='error']");
  assert.match(await page.$eval("[data-password-change-form] [data-banner='error']", (e) => e.textContent), /I am human/);
  await page.$eval("[data-password-change-form]", (form) => {
    const token = Object.assign(document.createElement("input"), { type: "hidden", name: "captchaToken", value: "passed" });
    form.append(token); // what the hCaptcha widget does
  });
  await page.click("[data-password-change-form] button[type=submit]");
  await page.waitForSelector("[data-password-changed]");
  await env.supabase().requireCaptcha(false);
  assert.match(await page.$eval("[data-password-changed]", (e) => e.textContent), /other devices will need to sign in again when their current access tokens expire/i);
  assert.equal(await page.$("[data-dialog='password-dialog']"), null, "the dialog closes after a successful update");
  assert.equal((await env.supabase().state()).sessions.filter((s) => s.email === who.email).length, 1, "only the device that changed the password keeps its refresh session");

  await logOut(page);
  await env.supabase().resetLimits();
  await submitLogin(page, who);
  assert.match(await page.$eval("[data-banner='error']", (e) => e.textContent), /Email or password is wrong/);
  await submitLogin(page, { ...who, password: "Updated-Heap-92!" });
  assert.equal(new URL(page.url()).pathname, "/learn", "the new password works");
  assert.deepEqual([...page.errors, ...otherPage.errors], []);
  await env.supabase().resetLimits();
  await otherPage.close();
  await page.close();
});

test("the session lives only in httpOnly, Secure, SameSite cookies: page scripts can't read a token anywhere", async () => {
  const page = await freshPage();
  await submitLogin(page, STUDENT);
  const cookies = await page.browserContext().cookies();
  const auth = cookies.filter((c) => c.name.startsWith("sb-"));
  assert.ok(auth.length > 0, "a session cookie is set");
  for (const c of auth) {
    assert.equal(c.httpOnly, true, c.name);
    assert.equal(c.secure, true, c.name);
    assert.equal(c.sameSite, "Lax", c.name);
  }
  const visible = await page.evaluate(() => ({ cookie: document.cookie, local: JSON.stringify(localStorage), session: JSON.stringify(sessionStorage) }));
  for (const [where, text] of Object.entries(visible)) {
    assert.doesNotMatch(text, /sb-|access_token|refresh_token|eyJ/, `${where} has no token`);
  }
  const html = await page.content();
  assert.doesNotMatch(html, /access_token|refresh_token|test-publishable-key|127\.0\.0\.1:\d+/, "no token, key or Supabase address in the page");
  await page.close();
});

test("a wrong password gets one plain message, and repeated guesses are rate-limited", async () => {
  const page = await freshPage();
  const target = { email: "victim@heaphop.test", password: "Victim-Pass-77", fullName: "Victim", university: "Air University" };
  await env.supabase().addUser(target);
  await submitLogin(page, { email: target.email, password: "wrong-guess-1" });
  assert.equal(await page.$eval("[data-banner='error']", (e) => e.textContent), "Email or password is wrong.");
  await submitLogin(page, { email: "nobody@heaphop.test", password: "wrong-guess-1" });
  assert.equal(await page.$eval("[data-banner='error']", (e) => e.textContent), "Email or password is wrong.", "same answer for an unknown email");
  for (let i = 0; i < 8; i++) await submitLogin(page, { email: target.email, password: `wrong-guess-${i}` });
  assert.match(await page.$eval("[data-banner='error']", (e) => e.textContent), /Too many attempts/);
  await submitLogin(page, target);
  assert.match(await page.$eval("[data-banner='error']", (e) => e.textContent), /Too many attempts/, "even the right password waits");
  await env.supabase().resetLimits();
  await page.close();
});

test("after logging in you only ever go to a page on this site (no open redirect)", async () => {
  const page = await freshPage();
  await submitLogin(page, STUDENT, "https://evil.example/steal");
  assert.equal(new URL(page.url()).origin, origin());
  assert.equal(new URL(page.url()).pathname, "/learn");
  await page.close();
});

test("log out works from the header, and a log-out request from another site is refused (CSRF)", async () => {
  const forged = await fetch(origin() + "/auth/logout", { method: "POST", headers: { origin: "https://evil.example" }, redirect: "manual" });
  assert.equal(forged.status, 403);
  const page = await freshPage();
  await submitLogin(page, STUDENT);
  await logOut(page);
  assert.equal(new URL(page.url()).pathname, "/");
  await page.goto(origin() + "/learn", { waitUntil: "load" });
  assert.equal(new URL(page.url()).pathname, "/login");
  await page.close();
});

test("MFA: set it up with an authenticator code, then every login asks for a fresh code", async () => {
  const who = { email: "mfa.user@heaphop.test", password: "Mfa-Heap-Pass-5", fullName: "Mfa User", university: "FAST" };
  await env.supabase().addUser(who);
  const page = await freshPage();
  await submitLogin(page, who, "/account");
  assert.equal(new URL(page.url()).pathname, "/account");
  await page.click("[data-settings-tab='security']");
  await page.click("[data-mfa-start]");
  await page.waitForSelector("[data-mfa-qr]");
  const secret = await page.$eval("[data-account-mfa] code", (c) => c.textContent);
  await page.type("[data-account-mfa] #f-code", "000000");
  await page.click("[data-account-mfa] button[type=submit]");
  await page.waitForSelector("[data-field-error='code']");
  await page.$eval("[data-account-mfa] #f-code", (i) => (i.value = ""));
  await page.type("[data-account-mfa] #f-code", totp(secret));
  await page.click("[data-account-mfa] button[type=submit]");
  await page.waitForFunction(() => document.querySelector("[data-account-mfa] [data-banner='ok']")?.textContent.includes("MFA is on"));

  await logOut(page);
  await submitLogin(page, who, "/editor");
  assert.equal(new URL(page.url()).pathname, "/login/mfa", "the password alone is not enough");
  await page.goto(origin() + "/editor", { waitUntil: "load" });
  assert.equal(new URL(page.url()).pathname, "/login/mfa", "the gate holds until the code is entered");
  await page.type("#f-code", totp(secret));
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-mfa-form] button[type=submit]")]);
  assert.equal(new URL(page.url()).pathname, "/editor");
  await page.close();
});

test("the admin sees users and counts and can disable an account; the disabled user is shut out at once", async () => {
  const victim = { email: "to.disable@heaphop.test", password: "Disable-Me-123", fullName: "Zara Disabled", university: "COMSATS" };
  await env.supabase().addUser(victim);
  const student = await freshPage();
  await submitLogin(student, victim);
  assert.equal(new URL(student.url()).pathname, "/learn");
  const denied = await student.goto(origin() + "/admin", { waitUntil: "load" });
  assert.equal(denied.status(), 404, "students get a plain 404 at /admin");
  assert.doesNotMatch(await student.content(), /data-admin-users|Users per university/);
  assert.equal((await student.goto(origin() + "/admin/accounts", { waitUntil: "load" })).status(), 404, "and at every page under it");
  await student.goto(origin() + "/learn", { waitUntil: "load" });
  assert.equal(await student.$("a[href='/admin']"), null, "no link to Admin for a student");

  const admin = await freshPage();
  await admin.setViewport({ width: 1280, height: 800 });
  await submitLogin(admin, ADMIN, "/admin");
  assert.equal(new URL(admin.url()).pathname, "/admin");
  assert.deepEqual(await admin.$$eval("[data-nav-item]", (all) => all.map((a) => a.dataset.navItem)), ["overview", "accounts", "universities", "audit"]);
  const stats = await admin.$eval("[data-admin-stats]", (e) => e.textContent);
  assert.match(stats, /Accounts\d+/);
  assert.ok(await admin.$("[data-insight-chart='signups'] svg"), "30-day sign-up trend is rendered");
  assert.ok(await admin.$("[data-insight-chart='account-health'] [role='img']"), "active/disabled account chart is rendered");
  const roleChart = await admin.$eval("[data-insight-chart='account-mix']", (el) => el.textContent ?? "");
  assert.match(roleChart, /Students/);
  assert.match(roleChart, /Teachers/);
  assert.match(roleChart, /Admins/);
  assert.ok(await admin.$("[data-insight-chart='universities']"), "university ranking chart is rendered");
  await admin.goto(origin() + "/learn", { waitUntil: "load" });
  assert.equal(await admin.$$eval("header nav a[href='/admin']", (all) => all.filter((a) => a.checkVisibility()).length), 1, "the site header links to Admin");
  await admin.click("header nav a[href='/admin']");
  await admin.waitForSelector("[data-nav-item='accounts']");
  await Promise.all([admin.waitForNavigation({ waitUntil: "load" }), admin.click("[data-nav-item='accounts']")]);
  assert.ok(await admin.$(`[data-user-row="${victim.email}"]`));
  assert.match(await admin.$eval("[data-admin-users]", (e) => e.textContent), /COMSATS/);
  await admin.type("[data-account-search]", victim.email);
  await admin.waitForFunction(() => document.querySelectorAll("[data-admin-users] [data-user-row]").length === 1);
  await admin.click("[data-account-status='active']");
  assert.ok(await admin.$(`[data-user-row="${victim.email}"]`), "the Active filter keeps the active account");
  await admin.click("[data-account-status='disabled']");
  assert.equal(await admin.$("[data-user-row]"), null, "the Disabled filter excludes active accounts");
  await admin.click("[data-account-status='all']");
  await admin.click("[data-account-search]", { count: 3 });
  await admin.keyboard.press("Backspace");
  await admin.waitForFunction(() => document.querySelectorAll("[data-admin-users] [data-user-row]").length > 1);
  // Disabling asks first, and Cancel changes nothing.
  await admin.click(`[data-user-row="${victim.email}"] button[role="switch"]`);
  await admin.waitForSelector("[data-dialog='disable-account']");
  await admin.keyboard.press("Escape");
  await admin.waitForFunction(() => !document.querySelector("[data-dialog]"));
  assert.equal(await admin.$eval(`[data-user-row="${victim.email}"] button[role="switch"]`, (b) => b.getAttribute("aria-checked")), "true");
  await admin.click(`[data-user-row="${victim.email}"] button[role="switch"]`);
  await admin.click("[data-confirm-disable]");
  // Look at the status cell only: this student's name also contains "Disabled".
  await admin.waitForFunction((email) => document.querySelector(`[data-user-row="${email}"] [data-account-status-cell]`)?.textContent.startsWith("Disabled"), {}, victim.email);

  await student.goto(origin() + "/editor", { waitUntil: "load" });
  assert.equal(path(student), "/login", "the open session is ended");
  assert.ok(await student.$("[data-disabled-notice]"), "and the student is told why");
  assert.match(await student.$eval("[data-reference]", (e) => e.textContent), /^HH-[0-9A-F]{4}-[0-9A-F]{4}$/);
  await student.reload({ waitUntil: "load" });
  assert.equal(await student.$("[data-disabled-notice]"), null, "only once: the signal is used up");

  // A wrong password says only what it always says: nobody learns the account is disabled.
  await submitLogin(student, { ...victim, password: "Wrong-Password-9" });
  assert.match(await student.$eval("[data-banner='error']", (e) => e.textContent), /Email or password is wrong/);
  assert.equal(await student.$("[data-disabled-notice]"), null);

  // The right password: a clear notice, a reference code, and a pre-written review request.
  await submitLogin(student, victim);
  assert.equal(new URL(student.url()).pathname, "/login", "still signed out");
  assert.match(await student.$eval("[data-disabled-notice]", (e) => e.textContent), /Your account has been disabled.*believe this is a mistake/s);
  const reference = await student.$eval("[data-reference]", (e) => e.textContent);
  assert.match(reference, /^HH-[0-9A-F]{4}-[0-9A-F]{4}$/);
  const review = new URL(await student.$eval("[data-review-request] [data-mailto]", (a) => a.href));
  assert.equal(review.protocol + review.pathname, "mailto:heaphop.support@gmail.com");
  assert.ok(review.searchParams.get("subject").includes(reference) && review.searchParams.get("body").includes(`Reference code: ${reference}`));
  const gmail = new URL(await student.$eval("[data-review-request] [data-gmail]", (a) => a.href));
  assert.equal(gmail.origin + gmail.pathname, "https://mail.google.com/mail/");
  assert.ok(gmail.searchParams.get("su").includes(reference) && gmail.searchParams.get("body").includes(`Reference code: ${reference}`));
  assert.equal(await student.$eval("[data-review-request] [data-support-email]", (e) => e.textContent), "heaphop.support@gmail.com");
  const cookies = await student.cookies();
  assert.ok(!cookies.some((c) => c.name.includes("auth-token") && c.value), "no session was left behind");

  // The admin sees the same code next to the account, to match the request.
  await admin.reload({ waitUntil: "load" });
  assert.equal(await admin.$eval(`[data-user-row="${victim.email}"] [data-user-reference]`, (e) => e.textContent), reference);

  // Enabled again: the student can sign in at once, and the code is gone from the list.
  await admin.click(`[data-user-row="${victim.email}"] button[role="switch"]`);
  await admin.waitForFunction((email) => document.querySelector(`[data-user-row="${email}"]`)?.textContent.includes("Active"), {}, victim.email);
  assert.equal(await admin.$(`[data-user-row="${victim.email}"] [data-user-reference]`), null);
  await submitLogin(student, victim);
  assert.equal(new URL(student.url()).pathname, "/learn");
  await student.close();
  await admin.close();
});


test("admin creates a teacher with a unique initial password, controls the separate teacher list, and the teacher must rotate it before access", async () => {
  const admin = await freshPage();
  await admin.setViewport({ width: 1280, height: 800 });
  await submitLogin(admin, ADMIN, "/admin");
  await Promise.all([admin.waitForNavigation({ waitUntil: "load" }), admin.click("[data-create-link]")]);
  const teacher = { email: "first.teacher@heaphop.test", password: "Initial-Teacher-91!", fullName: "First Teacher", university: "Air University" };
  await admin.type("#teacher-full-name", teacher.fullName);
  await admin.type("#teacher-email", teacher.email);
  await admin.type("#f-university", teacher.university);
  await admin.type("#teacher-initial-password", teacher.password);
  await admin.type("#teacher-confirm-password", teacher.password);
  await admin.click("[data-create-teacher-form] button[type=submit]");
  await admin.waitForSelector("[data-admin-create-teacher] [data-banner='ok']");
  await admin.goto(origin() + "/admin/accounts", { waitUntil: "load" });
  await admin.click("#admin-teachers-tab");
  await admin.waitForFunction((email) => document.querySelector("[data-admin-teachers]")?.textContent.includes(email), {}, teacher.email);

  const row = `[data-admin-teachers] [data-teacher-row="${teacher.email}"]`;
  assert.ok(await admin.$(row), "teacher appears in its own account section");
  assert.equal(await admin.$(`[data-admin-users] [data-user-row="${teacher.email}"]`), null, "teacher is not mixed into Users Accounts");
  assert.ok(await admin.$(`${row} button[role="switch"][aria-label^="Disable"]`), "teacher can be disabled");
  assert.ok(await admin.$(`[data-admin-teachers] [data-delete-row="${teacher.email}"]`), "teacher has a delete control");

  await admin.click(`${row} button[role="switch"]`);
  await admin.click("[data-confirm-disable]");
  await admin.waitForFunction((email) => document.querySelector(`[data-admin-teachers] [data-teacher-row="${email}"]`)?.textContent.includes("Disabled"), {}, teacher.email);
  await admin.click(`${row} button[role="switch"]`);
  await admin.waitForFunction((email) => document.querySelector(`[data-admin-teachers] [data-teacher-row="${email}"]`)?.textContent.includes("Active"), {}, teacher.email);

  const page = await freshPage();
  await submitLogin(page, teacher);
  assert.equal(new URL(page.url()).pathname, "/change-password", "initial password cannot enter Learn or CMS");
  await page.goto(origin() + "/learn", { waitUntil: "load" });
  assert.equal(new URL(page.url()).pathname, "/change-password", "direct protected route navigation remains blocked");
  await page.type("#f-password", "Teacher-Private-92!");
  await page.type("#f-confirm", "Teacher-Private-92!");
  await page.click("[data-teacher-password-change] button[type=submit]");
  await page.waitForFunction(() => location.pathname === "/login");
  await page.waitForSelector("[data-banner=ok]");
  assert.match(await page.$eval("[data-banner=ok]", (e) => e.textContent ?? ""), /new password is set/);
  await page.waitForFunction(() => location.search === "", { timeout: 15000 });

  await submitLogin(page, teacher, "/teacher");
  assert.equal(new URL(page.url()).pathname, "/login", "the initial password no longer works");
  assert.match(await page.$eval("[data-banner='error']", (e) => e.textContent), /Email or password is wrong/);
  await submitLogin(page, { ...teacher, password: "Teacher-Private-92!" }, "/teacher");
  assert.equal(path(page), "/account", "after the new password, a teacher must set up two-factor sign-in");
  assert.ok(await page.$("[data-mfa-required]"), "the account page explains why");
  await page.goto(origin() + "/teacher", { waitUntil: "load" });
  assert.equal(path(page), "/account", "the workspace stays closed until two-factor sign-in is on");
  await page.click("[data-mfa-start]");
  await page.waitForSelector("[data-mfa-qr]");
  const secret = await page.$eval("[data-account-mfa] code", (c) => c.textContent);
  await page.type("[data-account-mfa] #f-code", totp(secret));
  await page.click("[data-account-mfa] button[type=submit]");
  await page.waitForSelector("[data-mfa-continue]");
  assert.ok(await page.$("[data-mfa-locked]"), "teachers cannot turn two-factor sign-in off");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-mfa-continue]")]);
  assert.equal(new URL(page.url()).pathname, "/teacher", "with two-factor sign-in on, the teacher reaches the workspace");

  // Deleting a teacher first hands their classrooms, lessons and files to another active teacher.
  const receiver = { email: "receiving.teacher@heaphop.test", password: "Receiving-Teacher-93!", fullName: "Receiving Teacher", university: "Air University", role: "teacher", mfa: "session" };
  await env.supabase().addUser(receiver);
  await admin.reload({ waitUntil: "load" });
  await admin.click("#admin-teachers-tab");
  await admin.click(`${row} [data-delete-row="${teacher.email}"]`);
  const teacherConfirmation = `[data-delete-confirmation="${teacher.email}"]`;
  await admin.waitForSelector(teacherConfirmation);
  await admin.select(`${teacherConfirmation} [data-receiver-select]`,
    await admin.$eval(`${teacherConfirmation} [data-receiver-select] option:last-child`, (o) => o.value));
  await admin.type(`${teacherConfirmation} input[name="confirmEmail"]`, teacher.email);
  await admin.click(`${teacherConfirmation} button[type="submit"]`);
  await admin.waitForFunction((email) => !document.querySelector(`[data-admin-teachers] [data-teacher-row="${email}"]`), {}, teacher.email);
  assert.equal(await admin.$(row), null, "teacher account is removed from the teacher roster");
  assert.match(await admin.$eval("[data-admin-teachers] [data-delete-banner]", (e) => e.textContent), /Moved .*receiving\.teacher@heaphop\.test/);
  await admin.goto(origin() + "/admin/audit", { waitUntil: "load" });
  await admin.waitForSelector("[data-admin-audit] [data-audit-row]");
  const auditText = await admin.$eval("[data-admin-audit]", (e) => e.textContent);
  for (const action of [/Created teacher account/, /Transferred teacher content/, /Deleted teacher account/, /Disabled account/]) assert.match(auditText, action);

  assert.deepEqual(admin.errors, []);
  assert.deepEqual(page.errors, []);
  await admin.close();
  await page.close();
});

test("the server logs never contain a password, an email or a token", async () => {
  const out = env.serverOutput();
  for (const secret of [STUDENT.password, ADMIN.password, STUDENT.email, "access_token", "refresh_token", "eyJ"]) {
    assert.ok(!out.includes(secret), `server output contains ${secret}`);
  }
});

test("the admin page answers 404 to visitors who aren't logged in, too", async () => {
  const page = await freshPage();
  const res = await page.goto(origin() + "/admin", { waitUntil: "load" });
  assert.equal(res.status(), 404);
  assert.equal(new URL(page.url()).pathname, "/admin", "no redirect hints that a login would help");
  await page.close();
});

test("the header: Learn, Editor, the student's Classroom, About, FAQ, then the profile icon with Account settings and Log out, and a small theme switch", async () => {
  const page = await freshPage();
  await submitLogin(page, STUDENT, "/learn");
  const links = await page.$$eval("header nav[aria-label=Site] a", (as) => as.map((a) => a.textContent));
  assert.deepEqual(links, ["Learn", "Editor", "Classroom", "About", "FAQ"]);
  const order = await page.$eval("header", (h) => [...h.querySelectorAll("nav[aria-label=Site], [data-profile-button], [data-theme-toggle]")]
    .map((e) => ("profileButton" in e.dataset ? "profile" : "themeToggle" in e.dataset ? "theme" : "nav")));
  assert.deepEqual(order, ["nav", "profile", "theme"]);
  const heights = () => page.evaluate(() => ["[data-theme-toggle]", "[data-profile-button]"].map((sel) => document.querySelector(sel).getBoundingClientRect().height));
  await page.setViewport({ width: 1280, height: 800 });
  const [toggle, icon] = await heights();
  assert.ok(toggle < icon, `on a laptop the theme switch (${toggle}px) is smaller than the profile icon (${icon}px)`);
  await page.setViewport({ width: 800, height: 600 });
  assert.ok((await heights()).every((h) => h >= 40), "on touch screens both are big enough to tap");
  assert.equal(await page.$("[role=menu]"), null, "the menu starts closed");
  await openMenu(page);
  assert.deepEqual(await page.$$eval("[role=menuitem]", (items) => items.map((i) => i.textContent)), ["Account settings", "Classroom", "Log out"]);
  await page.keyboard.press("Escape");
  assert.equal(await page.$("[role=menu]"), null, "Escape closes it");
  await openMenu(page);
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click("[data-account-link]")]);
  assert.equal(new URL(page.url()).pathname, "/account");
  await page.click("[data-settings-tab='security']");
  assert.ok(await page.$("[data-account-mfa] [data-mfa-start]"), "MFA is optional: off until you choose to set it up");
  await page.close();
});

test("forgot password: one plain answer for any email, then the emailed link lets you choose a new password", async () => {
  const who = { email: "forgetful@heaphop.test", password: "Old-Heap-Pass-1", fullName: "Forgetful Student", university: "UET" };
  await env.supabase().addUser(who);
  const page = await freshPage("/login");
  await page.click("[data-forgot-link]");
  // Wait for the route to actually change rather than racing a single navigation event,
  // which on a slow CI runner can resolve before the forgot-password page is in place.
  for (let i = 0; i < 150 && new URL(page.url()).pathname !== "/forgot-password"; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(new URL(page.url()).pathname, "/forgot-password");
  const ask = async (email) => {
    await page.goto(origin() + "/forgot-password", { waitUntil: "load" });
    await page.type("#f-email", email);
    await page.click("[data-forgot-form] button[type=submit]");
    await page.waitForSelector("[data-banner]");
    return page.$eval("[data-banner]", (b, e) => b.textContent.replace(e, "EMAIL"), email);
  };
  const unknown = await ask("nobody.here@heaphop.test");
  const known = await ask(who.email);
  assert.equal(known, unknown, "the answer doesn't reveal who has an account");
  assert.match(known, /sent it a link/);
  assert.equal(await env.supabase().linkCode("nobody.here@heaphop.test"), null);

  const code = await env.supabase().linkCode(who.email);
  assert.ok(code, "a reset link was sent to the real account");
  await page.goto(`${origin()}/auth/callback?code=${code}`, { waitUntil: "load" });
  assert.equal(new URL(page.url()).pathname, "/reset-password");
  await page.type("#f-password", "weak");
  await page.type("#f-confirm", "weak");
  await page.click("[data-reset-form] button[type=submit]");
  await page.waitForSelector("[data-field-error='password']");
  const fresh = "New-Heap-Pass-2";
  await page.$eval("#f-password", (i) => (i.value = ""));
  await page.$eval("#f-confirm", (i) => (i.value = ""));
  await page.type("#f-password", fresh);
  await page.type("#f-confirm", fresh);
  await page.click("[data-reset-form] button[type=submit]");
  await page.waitForSelector("[data-banner='ok']");

  await logOut(page);
  await submitLogin(page, who);
  assert.equal(await page.$eval("[data-banner='error']", (e) => e.textContent), "Email or password is wrong.", "the old password no longer works");
  await submitLogin(page, { ...who, password: fresh });
  assert.equal(new URL(page.url()).pathname, "/learn");

  const reused = await fetch(`${origin()}/auth/callback?code=${code}`, { redirect: "manual" });
  assert.match(reused.headers.get("location") ?? "", /\/login\?n=[A-Za-z0-9_-]+$/, "a used link can't sign anyone in again");
  await page.close();
});

test("a reset link opened in another browser does not sign that browser in (PKCE)", async () => {
  const who = { email: "pkce.check@heaphop.test", password: "Pkce-Heap-Pass-3", fullName: "Pkce Check", university: "UET" };
  await env.supabase().addUser(who);
  const asker = await freshPage("/forgot-password");
  await asker.type("#f-email", who.email);
  await asker.click("[data-forgot-form] button[type=submit]");
  await asker.waitForSelector("[data-banner='ok']");
  const code = await env.supabase().linkCode(who.email);
  const stranger = await freshPage();
  await stranger.goto(`${origin()}/auth/callback?code=${code}`, { waitUntil: "load" });
  assert.equal(new URL(stranger.url()).pathname, "/login");
  await stranger.goto(origin() + "/reset-password", { waitUntil: "load" });
  assert.equal(new URL(stranger.url()).pathname, "/login");
  await asker.close();
  await stranger.close();
});

test("the two-factor step follows the account's own record on every page", async () => {
  const who = { email: "mfa.record@heaphop.test", password: "Record-Heap-Pass-6", fullName: "Mfa Record", university: "FAST", mfa: "factor" };
  await env.supabase().addUser(who);
  const page = await freshPage();
  await submitLogin(page, who);
  assert.equal(new URL(page.url()).pathname, "/login/mfa");
  // Rewrite the user record stored in this browser's session cookie, as its owner could.
  const all = (await page.cookies()).filter((c) => /-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
  const stored = JSON.parse(Buffer.from(all.map((c) => c.value).join("").replace(/^base64-/, ""), "base64url").toString());
  assert.equal(stored.user.factors.length, 1);
  stored.user.factors = [];
  await page.deleteCookie(...all);
  const { name, value, size, session, ...attributes } = all[0]; // eslint-disable-line @typescript-eslint/no-unused-vars
  await page.setCookie({ ...attributes, name: name.replace(/\.\d+$/, ""), value: "base64-" + Buffer.from(JSON.stringify(stored)).toString("base64url") });
  for (const p of ["/learn", "/editor", "/account", "/classroom", "/reset-password"]) {
    await page.goto(origin() + p, { waitUntil: "load" });
    assert.equal(new URL(page.url()).pathname, "/login/mfa", p);
  }
  await env.supabase().resetLimits();
  await page.close();
});

test("the new-password page needs a freshly opened emailed link, and the link only leads to this site", async () => {
  const who = { email: "link.check@heaphop.test", password: "Link-Heap-Pass-7", fullName: "Link Check", university: "UET" };
  await env.supabase().addUser(who);
  const page = await freshPage();
  await submitLogin(page, who);
  assert.equal(new URL(page.url()).pathname, "/learn");
  await page.goto(origin() + "/reset-password", { waitUntil: "load" });
  assert.ok(await page.$("[data-reset-needs-link]"), "an ordinary sign-in is pointed to the account page");
  assert.equal(await page.$("[data-reset-form]"), null);

  await page.goto(origin() + "/forgot-password", { waitUntil: "load" });
  await page.type("#f-email", who.email);
  await page.click("[data-forgot-form] button[type=submit]");
  await page.waitForSelector("[data-banner='ok']");
  await page.deleteCookie({ name: "hh_after_auth", url: origin() });
  const code = await env.supabase().linkCode(who.email);
  await page.goto(`${origin()}/auth/callback?code=${code}&next=${encodeURIComponent("/.//evil.example/x")}`, { waitUntil: "load" });
  assert.equal(new URL(page.url()).origin, origin());
  assert.equal(new URL(page.url()).pathname, "/learn");
  await page.goto(origin() + "/reset-password", { waitUntil: "load" });
  assert.ok(await page.$("[data-reset-form]"), "the emailed link opens the form");

  // The form checks again when it is sent: swap in an ordinary sign-in while it is open.
  const other = await page.browserContext().newPage();
  await other.goto(origin() + "/learn", { waitUntil: "load" });
  await logOut(other);
  await submitLogin(other, who);
  await other.close();
  await page.type("#f-password", "Another-Heap-Pass-8");
  await page.type("#f-confirm", "Another-Heap-Pass-8");
  await page.click("[data-reset-form] button[type=submit]");
  await page.waitForSelector("[data-banner='error']");
  assert.match(await page.$eval("[data-banner='error']", (e) => e.textContent), /link has expired/);
  await env.supabase().resetLimits();
  await page.close();
});

test("the login page shows the live 3D list beside the form, and sign-up shows Byte, without a single error", async () => {
  const page = await freshPage("/login");
  await page.setViewport({ width: 1400, height: 900 });
  await page.reload({ waitUntil: "networkidle0" });
  assert.ok(await page.$("[data-auth-aside] canvas[data-heap-scene]"), "the 3D panel is beside the login form");
  assert.ok(await page.$("[data-login-form]"));
  await new Promise((r) => setTimeout(r, 1500));
  assert.deepEqual(page.errors, [], "no errors, even where WebGL is unavailable");
  if (await page.$eval("canvas[data-heap-scene]", (c) => c.dataset.ready === "true")) {
    // cur rests on each node from head, and the glowing node is always the one cur is on
    const seen = await page.evaluate(() => new Promise((done) => {
      const c = document.querySelector("canvas[data-heap-scene]");
      const order = [];
      // Stop as soon as the walk from head through 0,1,2,3,4 has been seen, and otherwise give
      // it up to 25s — a slow CI runner animates the list far slower than a desktop.
      const t = setInterval(() => {
        const n = c.dataset.curNode;
        if (n && n !== "-1" && order.at(-1) !== n) order.push(n);
        const s = order.indexOf("0");
        if (s >= 0 && order.slice(s, s + 5).join() === "0,1,2,3,4") { clearInterval(t); done(order); }
      }, 40);
      setTimeout(() => { clearInterval(t); done(order); }, 25000);
    }));
    const start = seen.indexOf("0");
    assert.ok(start >= 0, `cur rests on head: ${seen}`);
    assert.deepEqual(seen.slice(start, start + 5), ["0", "1", "2", "3", "4"], `cur visits every node in order: ${seen}`);
  }
  await page.goto(origin() + "/signup", { waitUntil: "networkidle0" });
  assert.ok(await page.$("[data-auth-aside] [data-byte-hero]"), "Byte is beside the sign-up form");
  assert.equal(await page.$("canvas[data-heap-scene]"), null);
  await page.setViewport({ width: 600, height: 900 });
  assert.equal(await page.$eval("[data-auth-aside]", (a) => getComputedStyle(a).display), "none", "phones get just the form");
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("an admin deletes an account by retyping its email, never their own, and the page updates at once", async () => {
  const victim = { email: "to.delete@heaphop.test", password: "Delete-Me-321", fullName: "Gone Soon", university: "FAST" };
  await env.supabase().addUser(victim);
  const admin = await freshPage();
  await admin.setViewport({ width: 1280, height: 800 });
  await submitLogin(admin, ADMIN, "/admin");
  assert.equal(new URL(admin.url()).pathname, "/admin");
  const count = () => admin.$eval("[data-stat='users']", (e) => Number(e.textContent));
  const usersBefore = await count();
  await admin.goto(origin() + "/admin/accounts", { waitUntil: "load" });

  const row = `[data-delete-row="${victim.email}"]`;
  assert.ok(await admin.$(row), "the victim row has a delete control");
  assert.equal(await admin.$(`[data-delete-row="${ADMIN.email}"]`), null, "no delete control on the admin's own row");
  await admin.click(row);
  const confirmation = `[data-delete-confirmation="${victim.email}"]`;
  await admin.waitForSelector(confirmation);
  assert.equal(await admin.$eval(confirmation, (form) => form.closest("[data-user-row]")), null, "the confirmation is mounted outside the responsive account row");
  assert.equal(await admin.$(`${confirmation} input[type="password"]`), null, "the dialog asks for no password");

  const set = (v) => admin.$eval(`${confirmation} input[name="confirmEmail"]`, (el, x) => { el.value = x; }, v);
  const submitExpect = async (sub) => {
    await admin.waitForSelector(confirmation);
    await admin.click(`${confirmation} button[type="submit"]`);
    await admin.waitForFunction((s) => document.querySelector("[data-delete-banner]")?.textContent.includes(s), {}, sub);
  };

  // A different email: refused, account untouched.
  await set("someone.else@heaphop.test");
  await submitExpect("match this account");
  assert.ok(await admin.$(`[data-user-row="${victim.email}"]`), "still there after a mismatched email");

  // The matching email (any letter case): deleted, and the list updates without a reload.
  await set(victim.email.toUpperCase());
  await submitExpect("Deleted");
  await admin.waitForFunction((email) => !document.querySelector(`[data-user-row="${email}"]`), {}, victim.email);
  await admin.goto(origin() + "/admin", { waitUntil: "load" });
  assert.equal(await count(), usersBefore - 1, "the user count drops");

  // The deleted user can no longer sign in.
  const gone = await freshPage();
  await submitLogin(gone, victim);
  assert.equal(new URL(gone.url()).pathname, "/login", "the deleted account cannot log in");
  assert.match(await gone.$eval("[data-banner='error']", (e) => e.textContent), /Email or password is wrong/);
  assert.deepEqual(admin.errors, []);
  await admin.close();
  await gone.close();
});
