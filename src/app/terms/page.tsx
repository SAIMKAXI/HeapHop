import { pageMetadata } from "@/app/page-metadata";
import type { ReactNode } from "react";
import { PageFrame } from "@/ui/site/page-frame";
import { PageScene } from "@/ui/three/page-scene";
import { supportMailto } from "@/ui/site/links";
import { SupportEmail } from "@/ui/site/support-email";
import { panel, textLink } from "@/ui/styles";

export const metadata = pageMetadata({
  title: "Terms of service",
  description: "The rules for using HeapHop, in plain words.",
  path: "/terms",
});

const CONTACT_EMAIL = supportMailto("Question about the HeapHop terms");

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={`${panel} mb-5 break-inside-avoid p-6`} data-terms-section>
    <h2 className="text-lg font-bold">{title}</h2>
    <div className="mt-2 space-y-2 leading-relaxed text-muted-foreground">{children}</div>
  </section>
);

// Keep this page short and true to what the site does (accounts, the "I am human" check, the rate
// limits, admins disabling accounts, code staying in the browser). Change the date when anything changes.
export default function TermsPage() {
  return (
    <PageFrame
      current="terms"
      title="Terms of service"
      intro="Last updated 30 December 2026. HeapHop is a free learning tool made by students. Use it fairly, keep your account safe, and respect the rights in anything you upload."
      scene={<PageScene name="terms" />}
    >
      <div data-reveal-children className="gap-5 md:columns-2">
        <Section title="What HeapHop is">
          <p>
            A free tool that shows how C++ programs use memory, made by a team of students at Air University as their
            Data Structures semester project. By using it you agree to these terms.
          </p>
        </Section>
        <Section title="Your account">
          <p>
            Students create their own accounts. Teacher accounts are provisioned by the HeapHop team, which sets an
            initial password that the teacher must change at first login. Students may enable an authenticator app for
            two-step sign-in; teachers and administrators must use one. You can change your password in Account → Security
            after confirming your current password, or request a password-reset link from the sign-in page if you forget it.
            Use your own name and an email address that is yours, and make one account per person. Keep your password to
            yourself: you are responsible for what is done with your account. You can request account deletion as the <a href="/privacy" className={textLink}>privacy policy</a>{" "}
            explains.
          </p>
        </Section>
        <Section title="Fair use">
          <p>
            Do not try to get into other people&apos;s accounts, overload or attack the site, get around the &quot;I am human&quot; check
            or the limits on attempts, upload malware or harmful files, infringe someone else&apos;s rights, or use HeapHop to
            harm anyone. We may restrict access, remove material or disable an account when needed to protect users,
            rights holders or the service.
          </p>
        </Section>
        <Section title="Your code and lesson drafts">
          <p>
            Programs you type or paste into the website Editor remain yours and are executed in your browser; they are
            not uploaded to be run on our servers. Programs you save are associated with your account, and a local copy
            stays in this browser. The input you provide to a program is not saved. The VS Code extension runs locally in
            VS Code. This does not apply to content you deliberately save in the Teacher workspace: teacher lesson drafts
            and their code, inputs and checkpoints are sent to HeapHop and stored so the workspace can provide editing
            and preview features.
          </p>
        </Section>

        <Section title="Teacher-uploaded materials">
          <p>
            Only active teacher accounts can upload teaching materials. Supported files are PDF, DOCX and C++ source/header
            files, with a maximum size of 10 MiB per file and 200 MiB per teacher. Uploads are stored in private storage and remain private unless
            the teacher explicitly shares them with a classroom; only students enrolled in that classroom can then open them.
          </p>
          <p>
            You keep ownership of material you upload. By uploading it, you give HeapHop a limited, non-exclusive
            permission to receive, store, process, preview and deliver that material only as needed to operate the Teacher
            workspace and, when you choose to share it, make it available to students enrolled in the classrooms you choose. This
            permission applies while the material is stored for the service, including technical copies needed for service
            operation and provider retention described in the <a href="/privacy" className={textLink}>privacy policy</a>.
          </p>
          <p>
            Upload only material you created or are authorised to use and share. You are responsible for having any
            permissions, licences and consents that are needed. Do not upload copyrighted or confidential material without
            permission, personal information you are not authorised to disclose, malware, exploit files, or content that is
            illegal, harmful or violates another person&apos;s rights.
          </p>
          <p>
            A teacher can stop sharing or delete a file. Stopping sharing removes future access through HeapHop, but it
            cannot retrieve copies students already downloaded or otherwise saved.
          </p>
        </Section>

        <Section title="Classroom sharing">
          <p>
            Classroom sharing is controlled by the teacher. A teacher can run several classrooms. Students request to join
            with a join code, and the teacher approves or rejects each request. A file or teacher-created lesson is available
            to students only when the teacher explicitly shares it with a classroom they are enrolled in. When a teacher
            archives a classroom, its students keep read-only access to what was already shared there. Choosing a Learn
            module is only a category selection; it does not publish or share the file. Shared teacher material is labelled
            as teacher-uploaded and is not presented as official HeapHop course content.
          </p>
        </Section>
        <Section title="What the pictures are for">
          <p>
            HeapHop runs a part of C++ and draws a model of memory to help you learn. It is not a compiler, so do not rely
            on it to judge code for marks or real work. A local browser copy of your Editor programs may be lost if you
            clear browser data; programs saved to your account remain available in your account.
          </p>
        </Section>
        <Section title="No guarantee">
          <p>
            HeapHop is offered free and as it is. It may change, have mistakes or be unavailable at times, and as far as the
            law allows, the team is not responsible for any loss from using it. The site, its code and its original course content belong
            to the HeapHop team. Users retain ownership of their own uploaded materials under the terms above.
          </p>
        </Section>
        <Section title="Changes and contact">
          <p>Changes are published on this page with a new date. Questions can be sent to our support email.</p>
          <SupportEmail mailto={CONTACT_EMAIL} mark="terms-contact" />
        </Section>
      </div>
    </PageFrame>
  );
}
