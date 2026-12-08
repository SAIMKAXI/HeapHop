import { test } from "node:test";
import assert from "node:assert/strict";
import { isSafeSupabaseTarget } from "../../src/server/policy";

const withEnv = (values: Record<string, string | undefined>, run: () => void) => {
  const keys = ["VERCEL_ENV", "VERCEL_GIT_COMMIT_REF", "TEACHER_CMS_TEST_SUPABASE_PROJECT_ID"] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) {
    const value = values[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try { run(); }
  finally {
    for (const key of keys) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

test("production deployment keeps its configured Supabase target", () => {
  withEnv({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: undefined }, () => {
    assert.equal(isSafeSupabaseTarget("https://wjzixjsdgefadwbcntsr.supabase.co"), true);
  });
});

test("preview fails closed if Vercel does not expose the Git ref", () => {
  withEnv({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: undefined }, () => {
    assert.equal(isSafeSupabaseTarget("https://wjzixjsdgefadwbcntsr.supabase.co"), false);
  });
});

test("the teacher CMS preview rejects missing, production and mismatched test projects", () => {
  withEnv({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feat/teacher-cms-modules-1-8", TEACHER_CMS_TEST_SUPABASE_PROJECT_ID: undefined }, () => {
    assert.equal(isSafeSupabaseTarget("https://wjzixjsdgefadwbcntsr.supabase.co"), false);
  });
  withEnv({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feat/teacher-cms-modules-1-8", TEACHER_CMS_TEST_SUPABASE_PROJECT_ID: "wjzixjsdgefadwbcntsr" }, () => {
    assert.equal(isSafeSupabaseTarget("https://wjzixjsdgefadwbcntsr.supabase.co"), false);
  });
  withEnv({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feat/teacher-cms-modules-1-8", TEACHER_CMS_TEST_SUPABASE_PROJECT_ID: "abcdefghijklmnopqrst" }, () => {
    assert.equal(isSafeSupabaseTarget("https://otherproject.supabase.co"), false);
    assert.equal(isSafeSupabaseTarget("https://abcdefghijklmnopqrst.supabase.co"), true);
  });
});

test("other identifiable preview branches are not subject to the teacher CMS project pin", () => {
  withEnv({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "main", TEACHER_CMS_TEST_SUPABASE_PROJECT_ID: undefined }, () => {
    assert.equal(isSafeSupabaseTarget("https://project.supabase.co"), true);
  });
});
