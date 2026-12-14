import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { serverSupabase } from "@/server/supabase";
import { TeacherMaterialForm } from "../teacher-material-form";

export const dynamic = "force-dynamic";

export default async function NewTeacherMaterialPage() {
  const viewer = await requireViewer("/teacher/materials/new");
  if (viewer.role !== "teacher") notFound();
  const { data } = await (await serverSupabase()).from("teacher_materials").select("size_bytes").eq("teacher_id", viewer.id);
  const usedBytes = (data ?? []).reduce((sum, row) => sum + Number(row.size_bytes ?? 0), 0);
  return <TeacherMaterialForm usedBytes={usedBytes} />;
}
