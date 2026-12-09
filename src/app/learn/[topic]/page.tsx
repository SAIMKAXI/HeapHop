import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOPICS, topicBySlug } from "@/ui/learn/topics";
import { LearnClient } from "../learn-client";
import { getViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import type { TeacherMaterialRecord } from "@/core/teacher-materials";

// /learn/<slug>: one topic's lessons and example programs. Unknown topics are a 404.
export const dynamic = "force-dynamic";
export const dynamicParams = false;
export const generateStaticParams = () => TOPICS.map((t) => ({ topic: t.slug }));

export async function generateMetadata({ params }: { params: Promise<{ topic: string }> }): Promise<Metadata> {
  const t = topicBySlug((await params).topic);
  return t ? { title: `${t.title} · Learn`, description: t.short } : {};
}

export default async function TopicRoute({ params }: { params: Promise<{ topic: string }> }) {
  const t = topicBySlug((await params).topic);
  if (!t) notFound();
  const viewer = await getViewer();
  let topicMaterials: TeacherMaterialRecord[] = [];
  let materialAudience: "teacher" | "student" | undefined;

  if (viewer?.role === "teacher" && viewer.mfaDone) {
    materialAudience = "teacher";
    const { data, error } = await (await serverSupabase()).from("teacher_materials")
      .select("id, title, description, file_name, file_extension, mime_type, size_bytes, shared_at, topic_slug, created_at")
      .eq("teacher_id", viewer.id)
      .eq("topic_slug", t.topic)
      .order("created_at", { ascending: false });
    if (error) console.warn("[learn] teacher-topic-materials: " + error.code);
    else topicMaterials = (data ?? []) as TeacherMaterialRecord[];
  } else if (viewer?.role === "student" && viewer.mfaDone) {
    materialAudience = "student";
    const { data, error } = await (await serverSupabase()).from("teacher_materials")
      .select("id, title, description, file_name, file_extension, mime_type, size_bytes, shared_at, topic_slug, created_at")
      .eq("topic_slug", t.topic)
      .not("shared_at", "is", null)
      .order("created_at", { ascending: false });
    if (error) console.warn("[learn] topic-teacher-materials: " + error.code);
    else topicMaterials = (data ?? []) as TeacherMaterialRecord[];
  }
  return <LearnClient topic={t.slug} topicMaterials={topicMaterials} materialAudience={materialAudience} />;
}
