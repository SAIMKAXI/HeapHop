import { notFound } from "next/navigation";
import { usedStorageBytes } from "@/server/queries/materials";
import { requireViewer } from "@/server/session";
import { TeacherMaterialForm } from "../teacher-material-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Upload a file" };

export default async function NewTeacherMaterialPage() {
  const viewer = await requireViewer("/teacher/materials/new");
  if (viewer.role !== "teacher") notFound();
  return <TeacherMaterialForm usedBytes={await usedStorageBytes(viewer.id)} />;
}
