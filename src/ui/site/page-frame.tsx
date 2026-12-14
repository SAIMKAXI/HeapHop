// The frame of every page that is read rather than used: header, content, footer.
// Content stays readable; the shared footer is one compact strip of links.
import type { ReactNode } from "react";
import { AppHeader } from "./app-header";
import { Logo } from "./logo";
import { ScrollReveal } from "./scroll-reveal";
import { FOOTER_LINKS, type SitePage } from "./links";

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
      <footer data-site-footer className="relative border-t border-card-border bg-card px-5 py-5 sm:py-6">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/60 to-transparent" />
        <div className="mx-auto flex max-w-6xl flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          <div className="flex items-center justify-between gap-4 lg:justify-start">
            <a href="/" aria-label="HeapHop home" className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
              <Logo size={24} />
              <span className="font-bold tracking-tight text-foreground">HeapHop</span>
            </a>
            {EXTENSION_LINK && (
              <a href={EXTENSION_LINK.href}
                className="inline-flex min-h-10 shrink-0 items-center rounded-lg border border-accent/30 bg-accent-dim px-3 text-xs font-semibold text-foreground transition-colors hover:border-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:hidden">
                VS Code extension
              </a>
            )}
          </div>

          <nav aria-label="Footer navigation">
            <ul className="-mx-2 flex flex-wrap items-center gap-x-1 gap-y-0">
              {FOOTER_LINKS.filter((link) => link !== EXTENSION_LINK).map((link) => (
                <li key={link.href}>
                  <a href={link.href} aria-current={link.page && current === link.page ? "page" : undefined}
                    className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent focus-visible:outline-2 focus-visible:outline-accent">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {EXTENSION_LINK && (
            <a href={EXTENSION_LINK.href}
              className="hidden min-h-10 shrink-0 items-center rounded-lg border border-accent/30 bg-accent-dim px-3 text-sm font-semibold text-foreground transition-colors hover:border-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:inline-flex">
              Get the VS Code extension
            </a>
          )}
        </div>
        <p className="mx-auto mt-2 max-w-6xl text-xs text-muted">
          Made by Cyber Security students at Air University <span aria-hidden>·</span> Learn C++ by seeing how it works.
        </p>
      </footer>
      <ScrollReveal />
    </div>
  );
}
