import { notFound } from "next/navigation";
import { requireViewer } from "@/server/session";
import { TeacherMaterialForm } from "../teacher-material-form";

export const dynamic = "force-dynamic";

export default async function NewTeacherMaterialPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer("/teacher/materials/new");
  if (viewer.role !== "teacher") notFound();
  const query = await searchParams;
  const error = query.error === "rate" ? "Too many upload attempts. Try again later."
    : query.error ? "The file could not be uploaded. Check the file type and size, then try again."
    : undefined;
  return <TeacherMaterialForm error={error} />;
}
