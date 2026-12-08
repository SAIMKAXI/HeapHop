import type { Metadata } from "next";
import { TeacherInviteForm } from "./teacher-invite-form";

export const metadata: Metadata = {
  title: "Activate your teacher account",
  description: "Accept your HeapHop teacher invitation and choose a password.",
};

export default function AcceptTeacherInvitationPage() {
  return <TeacherInviteForm />;
}
