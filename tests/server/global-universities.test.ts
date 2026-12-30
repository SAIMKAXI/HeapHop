import { test } from "node:test";
import assert from "node:assert/strict";
import { listInternationalUniversities } from "../../src/server/global-universities";

test("international directory requests the selected country and returns only its safe university names", async () => {
  let requestedUrl = "";
  let cacheSeconds: number | undefined;
  const payload = [
    { alpha_two_code: "US", name: "University of Washington" },
    { alpha_two_code: "CA", name: "University of Toronto" },
    { alpha_two_code: "US", name: "Georgia Institute of Technology" },
    { alpha_two_code: "US", name: "University of Washington" },
    { alpha_two_code: "US", name: "<script>alert(1)</script>" },
    { alpha_two_code: "US", name: "A".repeat(121) },
    { name: "Record without a country code" },
  ];

  const universities = await listInternationalUniversities("us", async (input, init) => {
    requestedUrl = input;
    cacheSeconds = init?.next?.revalidate;
    return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
  });

  assert.equal(new URL(requestedUrl).searchParams.get("country"), "United States");
  assert.equal(cacheSeconds, 86_400);
  assert.deepEqual(universities, [
    { id: 1, name: "Georgia Institute of Technology", aliases: [] },
    { id: 2, name: "University of Washington", aliases: [] },
  ]);
});

test("legacy directory country labels are mapped, and returned records are verified by ISO code", async () => {
  let requestedCountry = "";
  const universities = await listInternationalUniversities("TR", async (input) => {
    requestedCountry = new URL(input).searchParams.get("country") ?? "";
    return new Response(JSON.stringify([
      { alpha_two_code: "TR", name: "Sabanci University" },
      { alpha_two_code: "GR", name: "Athens University" },
    ]), { status: 200 });
  });

  assert.equal(requestedCountry, "Turkiye");
  assert.deepEqual(universities.map((item) => item.name), ["Sabanci University"]);
});

test("Pakistan and invalid country codes do not call the international directory", async () => {
  let called = false;
  const fetcher = async () => {
    called = true;
    throw new Error("should not fetch");
  };

  assert.deepEqual(await listInternationalUniversities("PK", fetcher), []);
  assert.deepEqual(await listInternationalUniversities("USA", fetcher), []);
  assert.equal(called, false);
});

test("an unavailable or malformed global directory is reported to the route handler", async () => {
  await assert.rejects(
    listInternationalUniversities("CA", async () => new Response("offline", { status: 503 })),
    /returned 503/,
  );
  await assert.rejects(
    listInternationalUniversities("CA", async () => new Response("not-json", { status: 200 })),
  );
});
