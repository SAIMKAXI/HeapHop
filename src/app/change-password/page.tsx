import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireViewer } from "@/server/session";
import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = { title: "Set your teacher password" };

export default async function ChangePasswordPage() {
  const viewer = await requireViewer("/change-password");
  if (viewer.role !== "teacher" || !viewer.mustChangePassword) redirect("/teacher");
  return <ChangePasswordForm />;
}
