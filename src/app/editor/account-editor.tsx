"use client";

import { useLayoutEffect } from "react";
import { runProgramOnDemand } from "@/runtime/lazy";
import { EditorShell } from "@/ui/editor/editor-shell";
import { startProgramSync } from "@/ui/editor/program-sync";

/** The Editor with the programs of the signed-in account. */
export function AccountEditor({ accountId }: { accountId: string }) {
  // Before the first paint, so another account's programs never flash up.
  useLayoutEffect(() => startProgramSync(accountId), [accountId]);
  return <EditorShell run={runProgramOnDemand} />;
}
