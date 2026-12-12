"use client";

// Learn runs programs in a Web Worker, so the shell is a client component; the pages only pick the topic.
import { runProgramOnDemand } from "@/runtime/lazy";
import { LearnShell } from "@/ui/learn/learn-shell";
import type { TeacherMaterialRecord } from "@/core/teacher-materials";

export function LearnClient({ topic, materials = [], topicMaterials = [], materialAudience }: {
  topic?: string;
  materials?: TeacherMaterialRecord[];
  topicMaterials?: TeacherMaterialRecord[];
  materialAudience?: "teacher" | "student";
}) {
  return <LearnShell run={runProgramOnDemand} topic={topic} materials={materials} topicMaterials={topicMaterials} materialAudience={materialAudience} />;
}
