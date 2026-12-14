// The frame of every page that is read rather than used: header, content, footer.
// Content stays readable and the shared footer gives its navigation room to breathe.
import type { ReactNode } from "react";
import { AppHeader } from "./app-header";
import { Logo } from "./logo";
import { ScrollReveal } from "./scroll-reveal";
import { FOOTER_LINKS, type SitePage } from "./links";

const FOOTER_GROUPS = [
  { title: "Explore", labels: ["Learn", "Editor", "Supported C++"] },
  { title: "Project", labels: ["About", "FAQ"] },
  { title: "Information", labels: ["Privacy", "Terms"] },
].map(({ title, labels }) => ({
  title,
  links: FOOTER_LINKS.filter(({ label }) => labels.includes(label)),
}));

const EXTENSION_LINK = FOOTER_LINKS.find(({ label }) => label === "VS Code extension");

interface PageFrameProps {
  current: SitePage;
  title?: string;
  /** One paragraph under the title. */
  intro?: ReactNode;
  /** A live picture for the right of a full-width header (with a title). */
  scene?: ReactNode;
  children: ReactNode;
}

export function PageFrame({ current, title, intro, scene, children }: PageFrameProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader current={current} />
      <main className="flex-1">
        {title && scene ? (
          <>
            <header data-page-hero className="border-b-2 border-card-border bg-[radial-gradient(ellipse_at_80%_40%,color-mix(in_srgb,var(--accent)_12%,transparent),transparent_60%)]">
              <div className="mx-auto grid max-w-6xl items-center gap-6 px-5 py-10 sm:py-12 lg:grid-cols-[1fr_minmax(0,32rem)]">
                <div data-reveal-children>
                  <h1 className="text-4xl font-black tracking-tight sm:text-5xl">{title}</h1>
                  {intro && <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">{intro}</p>}
                  <span className="mt-6 block h-1 w-16 rounded-full bg-accent" aria-hidden />
                </div>
                <div className="h-56 sm:h-72 lg:h-80" data-page-scene-box>{scene}</div>
              </div>
            </header>
            <div className="mx-auto max-w-6xl px-5 py-10 sm:py-12">{children}</div>
          </>
        ) : title ? (
          <article data-reveal-children className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
            <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
            {intro && <p className="mt-3 text-base leading-relaxed text-muted-foreground">{intro}</p>}
            <div data-reveal-children className="mt-8">{children}</div>
          </article>
        ) : children}
      </main>
      <footer data-site-footer className="relative overflow-hidden border-t border-card-border bg-card px-5 pb-7 pt-12 sm:pb-8 sm:pt-16">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/60 to-transparent" />
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-28 size-72 rounded-full bg-accent/5 blur-3xl" />

        <div className="relative mx-auto max-w-6xl">
          <div className="flex flex-col gap-6 border-b border-card-border pb-9 sm:flex-row sm:items-center sm:justify-between sm:pb-10">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
              <a href="/" aria-label="HeapHop home" className="group inline-flex w-fit items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                <span className="grid size-12 place-items-center rounded-2xl border border-card-border bg-background/60 shadow-sm transition-colors group-hover:border-accent/40">
                  <Logo size={32} />
                </span>
                <span className="text-xl font-bold tracking-tight text-foreground">HeapHop</span>
              </a>

              <p className="max-w-sm text-[15px] leading-7 text-muted-foreground">
                Made by Cyber Security students at Air University.
              </p>
            </div>

            {EXTENSION_LINK && (
              <a
                href={EXTENSION_LINK.href}
                className="inline-flex min-h-11 w-fit shrink-0 items-center rounded-xl border border-accent/30 bg-accent-dim px-4 text-sm font-semibold text-foreground transition-colors hover:border-accent/60 hover:bg-accent/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Get the VS Code extension
              </a>
            )}
          </div>

          <nav aria-label="Footer navigation" className="grid grid-cols-2 gap-x-10 gap-y-9 border-b border-card-border py-9 sm:grid-cols-3 sm:gap-x-14 sm:py-11">
            {FOOTER_GROUPS.map((group) => (
              <div key={group.title}>
                <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-muted">{group.title}</h2>
                <ul className="mt-4 space-y-2.5">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        aria-current={link.page && current === link.page ? "page" : undefined}
                        className="inline-flex min-h-10 min-w-10 items-center gap-2 text-[15px] leading-6 text-muted-foreground transition-colors hover:text-accent focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
                      >
                        {link.page && current === link.page && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />}
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <div className="flex flex-col gap-3 pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>HeapHop <span aria-hidden>·</span> Air University</span>
            <span>Learn C++ by seeing how it works.</span>
          </div>
        </div>
      </footer>
      <ScrollReveal />
    </div>
  );
}
