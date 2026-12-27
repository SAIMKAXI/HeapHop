// Programs kept with an account: the rules shared by the Editor, the server and the tests.
// The database enforces the same limits (supabase/migrations/20261227092928_*.sql).
import { MAX_SOURCE_CHARS } from "./types";

export const PROGRAM_ID = /^my:[\w-]{1,40}$/;
export const MAX_PROGRAM_TITLE = 80;
/** The Editor stops offering "New" here. */
export const MAX_PROGRAMS = 50;
/** An account and a browser hold twice that, so two full browsers can come together without losing one. */
export const MAX_STORED_PROGRAMS = 100;

/** A program as the account holds it. `version` goes up by one with every save. */
export interface SavedProgram {
  id: string;
  title: string;
  code: string;
  version: number;
}

/** A save: `version` is the one the browser last saw, or null for a program the account never had. */
export type ProgramSave = Omit<SavedProgram, "version"> & { version: number | null };

/** saved: the new version. stale: the account holds a newer copy. full: no room. */
export type SaveResult = { kind: "saved"; version: number } | { kind: "stale" } | { kind: "full" };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isVersion = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1;
const isTitle = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= MAX_PROGRAM_TITLE;

/** Reads a save sent by a browser; undefined unless every part of it is valid. */
export function readProgramSave(value: unknown): ProgramSave | undefined {
  if (!isRecord(value)) return undefined;
  const { id, title, code, version } = value;
  if (typeof id !== "string" || !PROGRAM_ID.test(id) || !isTitle(title)) return undefined;
  if (typeof code !== "string" || code.length > MAX_SOURCE_CHARS) return undefined;
  if (version !== null && !isVersion(version)) return undefined;
  return { id, title, code, version };
}

/** Reads the account's programs from a response; undefined if it isn't such a list. */
export function readSavedPrograms(value: unknown): SavedProgram[] | undefined {
  if (!isRecord(value) || !Array.isArray(value.programs)) return undefined;
  return value.programs.flatMap((row) => {
    const save = readProgramSave(row);
    return save && save.version !== null ? [{ ...save, version: save.version }] : [];
  });
}
