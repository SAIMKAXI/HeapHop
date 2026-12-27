// The Editor programs kept with an account. The database lets a user reach only their own rows,
// and refuses a save made from an older copy (see save_program in the migrations).
import type { ProgramSave, SavedProgram, SaveResult } from "@/core/saved-programs";
import { serverSupabase } from "./supabase";

/** Postgres error raised by save_program when the account has no room left. */
const FULL = "HH020";

function failed(what: string, error: { code?: string } | null): boolean {
  if (error) console.warn(`[programs] ${what}: ${error.code ?? "error"}`);
  return Boolean(error);
}

/** The visitor's programs, oldest first, or null if they can't be read. */
export async function savedPrograms(): Promise<SavedProgram[] | null> {
  const { data, error } = await (await serverSupabase()).from("saved_programs")
    .select("id, title, code, version").order("created_at", { ascending: true });
  return failed("read", error) ? null : (data ?? []) as SavedProgram[];
}

/** Null if the save failed for a reason that may pass. */
export async function saveProgram(program: ProgramSave): Promise<SaveResult | null> {
  const { data, error } = await (await serverSupabase()).rpc("save_program", {
    p_id: program.id, p_title: program.title, p_code: program.code, p_version: program.version,
  });
  if (error?.code === FULL) return { kind: "full" };
  if (failed("save", error)) return null;
  return typeof data === "number" ? { kind: "saved", version: data } : { kind: "stale" };
}

export async function deleteProgram(id: string): Promise<boolean> {
  const { error } = await (await serverSupabase()).rpc("delete_program", { p_id: id });
  return !failed("delete", error);
}
