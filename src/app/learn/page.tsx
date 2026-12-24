import { pageMetadata } from "@/app/page-metadata";
import { getViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import type { TeacherMaterialRecord } from "@/core/teacher-materials";
import { LearnClient } from "./learn-client";

export const metadata = pageMetadata({
  title: "Interactive C++ Data Structures Lessons",
  description: "Learn data structures by stepping through C++ programs. Explore linked lists, stacks, queues, trees, heaps and graphs with guided visual explanations.",
  path: "/learn",
});

export const dynamic = "force-dynamic";

export default async function LearnPage() {
  const viewer = await getViewer();
  let materials: TeacherMaterialRecord[] = [];
  let materialAudience: "teacher" | "student" | undefined;

  if (viewer?.role === "teacher" && viewer.mfaDone) {
    materialAudience = "teacher";
    const { data, error } = await (await serverSupabase()).from("teacher_materials")
      .select("id, title, description, file_name, file_extension, mime_type, size_bytes, shared_at, topic_slug, created_at")
      .eq("teacher_id", viewer.id)
      .order("created_at", { ascending: false });
    if (error) console.warn("[learn] teacher-materials: " + error.code);
    else materials = (data ?? []) as TeacherMaterialRecord[];
  } else if (viewer?.role === "student" && viewer.mfaDone) {
    materialAudience = "student";
    const { data, error } = await (await serverSupabase()).from("teacher_materials")
      .select("id, title, description, file_name, file_extension, mime_type, size_bytes, shared_at, topic_slug, created_at")
      .not("shared_at", "is", null)
      .order("created_at", { ascending: false });
    if (error) console.warn("[learn] classroom-materials: " + error.code);
    else materials = (data ?? []) as TeacherMaterialRecord[];
  }
  return <LearnClient materials={materials} materialAudience={materialAudience} />;
}
