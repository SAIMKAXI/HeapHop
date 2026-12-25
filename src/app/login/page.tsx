import { readNotice } from "@/server/notice";
import { ForgetNotice } from "@/app/_parts/forget-notice";
import { pageMetadata } from "@/app/page-metadata";
import { headers } from "next/headers";
import { DISABLED_HEADER } from "@/server/policy";
import { isReference, reviewMailto } from "@/server/reference";
import { safeNext } from "@/server/validate";
import { LoginForm } from "./login-form";

export const metadata = pageMetadata({
  title: "Log in",
  description: "Log in to HeapHop.",
  path: "/login",
});

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const key = readNotice(q.n);
  const notice = key === "passwordChanged" ? "Your new password is set. Log in to continue." : key === "confirmed" ? "Your email is confirmed. Log in to start." : undefined;
  // Set only by the proxy, once, right after it signed out an account that was just disabled
  // (never from the address: a link can't make this page say an account is disabled).
  const note = (await headers()).get(DISABLED_HEADER);
  const reference = isReference(note) ? note : null;
  const disabled = note ? { reference, reviewUrl: reviewMailto(reference) } : undefined;
  return <><ForgetNotice /><LoginForm next={safeNext(q.next, "")} notice={notice} noticeKind="ok" disabled={disabled} captchaSiteKey={process.env.HCAPTCHA_SITE_KEY} /></>;
}
