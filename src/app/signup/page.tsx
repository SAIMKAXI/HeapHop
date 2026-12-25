import { pageMetadata } from "@/app/page-metadata";
import { listUniversities } from "@/server/universities";
import { SignupForm } from "./signup-form";

export const metadata = pageMetadata({
  title: "Sign up",
  description: "Create a HeapHop account.",
  path: "/signup",
});

export default async function SignupPage() {
  return <SignupForm universities={await listUniversities()} captchaSiteKey={process.env.HCAPTCHA_SITE_KEY} />;
}
