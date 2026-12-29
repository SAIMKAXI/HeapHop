import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTRIES, COUNTRY_CODES } from "../../src/server/countries";
import { cleanCountryCode } from "../../src/server/validate";

test("country picker exposes a broad ISO country and territory list", () => {
  assert.ok(COUNTRIES.length >= 240);
  assert.ok(COUNTRY_CODES.has("PK"));
  assert.ok(COUNTRY_CODES.has("US"));
  assert.ok(COUNTRY_CODES.has("CA"));
  assert.equal(new Set(COUNTRIES.map((country) => country.code)).size, COUNTRIES.length);
  assert.equal(COUNTRIES.find((country) => country.code === "PK")?.name, "Pakistan");
  assert.equal(COUNTRIES.find((country) => country.code === "US")?.name, "United States");
});

test("server country validation accepts ISO codes case-insensitively and rejects missing or unknown codes", () => {
  assert.deepEqual(cleanCountryCode("pk"), { value: "PK" });
  assert.deepEqual(cleanCountryCode("US"), { value: "US" });
  assert.equal(cleanCountryCode("").error, "Choose your country or territory.");
  assert.equal(cleanCountryCode("ZZ").error, "Choose your country or territory.");
  assert.equal(cleanCountryCode("Pakistan").error, "Choose your country or territory.");
});
