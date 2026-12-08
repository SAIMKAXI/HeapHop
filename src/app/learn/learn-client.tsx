"use client";

// Learn runs programs in a Web Worker, so the shell is a client component; the pages only pick the topic.
import { runProgram } from "@/runtime";
import { LearnShell } from "@/ui/learn/learn-shell";
import type { TeacherMaterialRecord } from "@/core/teacher-materials";

export function LearnClient({ topic, materials = [] }: { topic?: string; materials?: TeacherMaterialRecord[] }) {
  return <LearnShell run={runProgram} topic={topic} materials={materials} />;
}
