import type { Metadata } from "next";
import Link from "next/link";
import { mayResetPassword, requireViewer } from "@/server/session";
import { AuthCard } from "@/ui/auth/form-bits";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  // Reached from the email link, which signs you in. If you set up MFA, the code comes first.
  await requireViewer("/reset-password");
  if (await mayResetPassword()) return <ResetForm />;
  // Signed in some other way, or the link was opened too long ago.
  return (
    <AuthCard title="Choose a new password" intro="This page works for an hour after you open the link in a password email.">
      <div className="space-y-3 text-sm" data-reset-needs-link>
        <p>Know your current password? <Link href="/account" className="font-semibold text-accent hover:underline">Change it on your account page</Link>.</p>
        <p>Forgot it? <Link href="/forgot-password" className="font-semibold text-accent hover:underline">Email me a new link</Link>.</p>
      </div>
    </AuthCard>
  );
}
