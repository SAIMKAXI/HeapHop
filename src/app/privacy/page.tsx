import { pageMetadata } from "@/app/page-metadata";
import type { ReactNode } from "react";
import { PageFrame } from "@/ui/site/page-frame";
import { PageScene } from "@/ui/three/page-scene";
import { supportMailto } from "@/ui/site/links";
import { SupportEmail } from "@/ui/site/support-email";
import { panel, textLink } from "@/ui/styles";

export const metadata = pageMetadata({
  title: "Privacy policy",
  description: "What HeapHop stores about you, who can see it, and how to have it deleted.",
  path: "/privacy",
});

// Both links open an email to support; the deletion one has its subject and text filled in.
const DELETE_EMAIL = supportMailto("Please delete my HeapHop account", "Please delete my HeapHop account and the personal data stored with it.\n\nI am sending this from the email address of the account.");
const CONTACT_EMAIL = supportMailto("Question about HeapHop");

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={`${panel} mb-5 break-inside-avoid p-6`} data-privacy-section>
    <h2 className="text-lg font-bold">{title}</h2>
    <div className="mt-2 space-y-2 leading-relaxed text-muted-foreground">{children}</div>
  </section>
);

// Keep this page true and short: every claim is checked against the code, the migrations in
// supabase/migrations and the hosting setup. Change the date when anything changes.
export default function PrivacyPage() {
  return (
    <PageFrame
      current="privacy"
      title="Privacy policy"
      intro="Last updated 30 December 2026. HeapHop stores account details, your Editor programs, your progress in shared lessons and, for teachers, drafts and uploaded materials."
      scene={<PageScene name="privacy" />}
    >
      <div data-reveal-children className="gap-5 md:columns-2">
        <Section title="Website Editor code and VS Code">
          <p>
            Website Editor programs run in your browser, not on our servers. HeapHop saves them to your account, so you can
            open them on another computer, and keeps a copy in that browser&apos;s local storage. The input you give a program is
            not saved. The VS Code extension runs locally, needs no account and sends us no programs.
          </p>
          <p>
            Teachers and other students cannot see your Editor programs. The Teacher workspace is different: lesson drafts and
            files uploaded by teachers are sent to HeapHop to store, preview and, when the teacher chooses, share with enrolled
            students.
          </p>
        </Section>
        <Section title="What we store">
          <p>
            Account information includes your name, email address and university. Supabase Auth manages your password;
            HeapHop does not store a readable/plaintext password. Students may enable an authenticator app for two-step
            sign-in; teacher and administrator accounts must use one. The authentication service stores the authenticator
            information needed to verify it. When you change your password while signed in, HeapHop asks you to confirm your
            current password. If you forget it, you can request a reset link by email. After a successful password change
            or reset, other devices may need to sign in again after their current sessions expire. For abuse prevention,
            request information such as network addresses and email addresses is processed to help detect repeated
            automated attempts.
          </p>
          <p>
            Teacher workspace information includes lesson drafts (such as their title, topic, code, input and checkpoints),
            and uploaded teaching files. For each uploaded file, HeapHop stores the file itself and related metadata such as
            its title, description, original file name, type, size, selected Learn module, owner and sharing status.
          </p>
          <p>
            When a student enters a teacher&apos;s join code, HeapHop stores a join request and its time until the teacher
            approves or rejects it. Approval stores the classroom membership and join time. The teacher&apos;s request list and
            classroom roster show the student&apos;s name and university; they do not expose the student&apos;s account email.
          </p>
          <p>
            When a student opens a lesson shared with their classroom, HeapHop stores when they first opened it and when they
            first reached its end. Answers given inside a lesson are not stored.
          </p>
        </Section>
        <Section title="Who can see your information">
          <p>
            You can access your own account and, as a teacher, your own drafts and uploaded materials. The HeapHop team
            can see account details needed to manage accounts, such as name, email, university and account status. HeapHop&apos;s account tools do not provide a browser view of private teacher lesson drafts or uploaded file
            contents.
          </p>
          <p>
            A teacher can see the names and universities of students who have requested to join or are enrolled in that
            teacher&apos;s classrooms, and which of the lessons shared with that classroom each enrolled student has opened and
            finished. A teacher stops seeing this when the student leaves the classroom. A student can access a teacher&apos;s lesson or file only when that teacher explicitly shares it
            with a classroom the student is enrolled in. Students do not see unshared files, and other teachers cannot browse
            another teacher&apos;s private workspace. Shared files are marked as teacher-uploaded in Learn.
          </p>
          <p>
            HeapHop keeps an audit log of account and classroom actions, such as creating, disabling or deleting accounts,
            approving join requests, and sharing lessons and files. Each entry records who acted, when, what was done and the
            account, classroom, lesson or file it applied to, including an account email where relevant. Only HeapHop
            administrators can read the audit log, and entries are deleted after one year.
          </p>
          <p>
            We do not sell personal information or use it for advertising. We use service providers to operate the website,
            authentication, database, private file storage and bot checks, as described below.
          </p>
        </Section>
        <Section title="Cookies">
          <p>
            Authentication cookies keep you signed in. There are no advertising cookies or third-party analytics tracking.
            Local settings, and a copy of your website Editor programs, are kept in browser storage on your device.
          </p>
        </Section>
        <Section title="Services we use">
          <p>
            <a href="https://supabase.com/privacy" className={textLink}>Supabase</a> provides authentication, the database and
            private object storage. <a href="https://vercel.com/legal/privacy-policy" className={textLink}>Vercel</a> hosts
            the website and processes requests made to it, including teacher-material upload requests.
          </p>
          <p>
            hCaptcha checks that sign-in, sign-up and password-reset requests come from a person, not a bot. When the check
            runs, it receives your IP address and basic information about your browser and device. It is run by
            Intuition Machines, Inc.; see their <a href="https://www.hcaptcha.com/privacy" className={textLink}>privacy policy</a>.
          </p>
        </Section>
        <Section title="Deleting your files and account">
          <p>
            Teachers can delete their own uploaded materials from the Teacher workspace. HeapHop removes the material
            record and requests removal of the stored file; if the storage service reports a cleanup error, the file may
            need administrator follow-up. Teachers can also stop sharing a material; that removes future access through
            HeapHop for classroom students, but it cannot remove a copy someone already downloaded.
          </p>
          <p>
            To request account deletion, email us from the email address associated with the account so we can verify the
            request. When a teacher account is deleted, the deletion process first disables access and transfers the
            teacher&apos;s classrooms (with their enrolled students), lessons and uploaded files to another teacher chosen by an
            administrator, so students keep access to what was shared with them. If no other active teacher exists, the
            teacher&apos;s classrooms, lessons and files are deleted together with the account instead. It then removes any
            remaining storage objects and deletes the account and workspace. If the transfer or cleanup cannot be completed,
            the account remains disabled and nothing is deleted until the issue is resolved. Audit log entries that mention
            the account are kept until they expire after one year, as described above.
          </p>
          <p>
            Deleting a program in the Editor removes it from your account. Deleting an account also deletes its programs and
            lesson progress, but not the copies in browsers on your devices; clear those in the browser&apos;s site data. Service-provider security records or backups may be retained
            under the provider&apos;s own retention terms.
          </p>
          <SupportEmail mailto={DELETE_EMAIL} mark="delete-request" label="The email is already written for you:" />
        </Section>
        <Section title="Changes and contact">
          <p>
            Changes are published on this page with a new date. Questions about your account or this policy can be sent to
            our support email. Our support team will never ask you to send your password or authenticator codes.
          </p>
          <SupportEmail mailto={CONTACT_EMAIL} mark="contact" />
        </Section>
      </div>
    </PageFrame>
  );
}
