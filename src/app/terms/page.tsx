import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageFrame } from "@/ui/site/page-frame";
import { PageScene } from "@/ui/three/page-scene";
import { supportMailto } from "@/ui/site/links";
import { SupportEmail } from "@/ui/site/support-email";

export const metadata: Metadata = { title: "Terms of service", description: "The rules for using HeapHop, in plain words." };

const link = "font-semibold text-accent underline-offset-4 hover:underline";
const CONTACT_EMAIL = supportMailto("Question about the HeapHop terms");

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-5 break-inside-avoid rounded-2xl border-2 border-card-border bg-card p-6" data-terms-section>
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
      intro="Last updated 30 November 2026. HeapHop is a free learning tool made by students. Use it fairly, keep your account safe, and treat what it shows as help for learning."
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
            Use your own name and an email address that is yours, and make one account per person. Keep your password to
            yourself: you are responsible for what is done with your account. You can have it deleted at any time, as the{" "}
            <a href="/privacy" className={link}>privacy policy</a> explains.
          </p>
        </Section>
        <Section title="Fair use">
          <p>
            Do not try to get into other people&apos;s accounts, overload or attack the site, get around the &ldquo;I am
            human&rdquo; check or the limits on attempts, or use HeapHop to harm anyone. We may disable an account that does.
          </p>
        </Section>
        <Section title="Your code">
          <p>Programs you write stay yours. They run only in your browser, and we never receive them.</p>
        </Section>
        <Section title="What the pictures are for">
          <p>
            HeapHop runs a part of C++ and draws a model of memory to help you learn. It is not a compiler, so do not rely
            on it to judge code for marks or real work. Programs saved in your browser can be lost if you clear its data.
          </p>
        </Section>
        <Section title="No guarantee">
          <p>
            HeapHop is offered free and as it is. It may change, have mistakes or be unavailable at times, and as far as the
            law allows, the team is not responsible for any loss from using it. The site, its code and its content belong
            to the HeapHop team.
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
