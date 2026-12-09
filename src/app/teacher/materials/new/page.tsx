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
    : query.error === "size" ? "This file is larger than the 20 MiB upload limit."
    : query.error ? "The upload was rejected. Check that the file is a valid PDF, DOCX, C++ source/header or TXT file, then try again."
    : undefined;
  return <TeacherMaterialForm error={error} />;
}
