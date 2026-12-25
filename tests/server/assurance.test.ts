import { test } from "node:test";
import assert from "node:assert/strict";
import { EMAIL_LINK_SECONDS, openedByEmailLink, twoFactorState } from "../../src/server/assurance";

test("two-factor state comes from the account's authenticators and the token's level", () => {
  assert.deepEqual(twoFactorState([], "aal1"), { hasMfa: false, mfaDone: true });
  assert.deepEqual(twoFactorState(undefined, undefined), { hasMfa: false, mfaDone: true });
  assert.deepEqual(twoFactorState([{ status: "unverified" }], "aal1"), { hasMfa: false, mfaDone: true });
  assert.deepEqual(twoFactorState([{ status: "verified" }], "aal1"), { hasMfa: true, mfaDone: false });
  assert.deepEqual(twoFactorState([{ status: "verified" }], undefined), { hasMfa: true, mfaDone: false });
  assert.deepEqual(twoFactorState([{ status: "verified" }], "aal2"), { hasMfa: true, mfaDone: true });
  assert.deepEqual(twoFactorState([], "aal2"), { hasMfa: false, mfaDone: true }, "the authenticator was just removed");
});

test("a new password without the current one needs a recently opened emailed link", () => {
  const now = 1_800_000_000;
  for (const method of ["recovery", "invite", "otp", "magiclink"]) assert.ok(openedByEmailLink([{ method, timestamp: now - 60 }], now), method);
  assert.ok(openedByEmailLink([{ method: "totp", timestamp: now }, { method: "recovery", timestamp: now - 60 }], now), "with a code entered after the link");
  assert.ok(!openedByEmailLink([{ method: "recovery", timestamp: now - EMAIL_LINK_SECONDS - 1 }], now), "too long ago");
  for (const amr of [undefined, null, "recovery", [], [null], ["recovery"], [{ method: "recovery" }], [{ method: "password", timestamp: now }], [{ method: "totp", timestamp: now }]]) {
    assert.ok(!openedByEmailLink(amr, now), JSON.stringify(amr));
  }
});
