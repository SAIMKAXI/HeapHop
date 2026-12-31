import { notFound } from "next/navigation";
import { sharedWith } from "@/server/queries/classrooms";
import { teacherMaterial } from "@/server/queries/materials";
import { requireViewer } from "@/server/session";
import { isUuid } from "@/server/validate";
import { MaterialEditForm } from "../../material-edit-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit file details" };

export default async function EditTeacherMaterialPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer("/teacher");
  if (viewer.role !== "teacher") notFound();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [material, classrooms] = await Promise.all([teacherMaterial(id), sharedWith(id)]);
  if (!material) notFound();
  return <MaterialEditForm materialId={material.id} fileName={material.file_name} sharedWith={classrooms}
    values={{ title: material.title, description: material.description, topicSlug: material.topic_slug ?? "" }} />;
}
