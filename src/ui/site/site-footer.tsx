// Compact footer: brand and primary pages on one row, with legal/support links beneath.
import { FOOTER_GROUPS, type SitePage } from "./links";
import { Logo } from "./logo";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const outside = (href: string) => (href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {});
const footerLinks = FOOTER_GROUPS.flatMap((group) => group.links);
const primaryLinks = footerLinks.filter((link) => Boolean(link.page) && link.page !== "privacy" && link.page !== "terms");
const legalLinks = footerLinks.filter((link) => link.page === "privacy" || link.page === "terms");
const supportLink = footerLinks.find((link) => !link.page);

const linkClass = "inline-flex min-h-10 items-center whitespace-nowrap rounded px-2 text-sm text-muted-foreground transition-colors hover:text-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent " + focus;

export function SiteFooter({ current }: { current: SitePage }) {
  return (
    <footer data-site-footer className="border-t border-card-border bg-header px-4 sm:px-6">
      <div className="mx-auto max-w-[1440px] py-4 sm:py-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <a
            href="/"
            aria-label="HeapHop home"
            className={"inline-flex min-h-10 shrink-0 items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight " + focus}
          >
            <Logo size={30} />
            HeapHop
          </a>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-1 gap-y-1 sm:justify-end">
            {primaryLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                {...outside(link.href)}
                aria-current={link.page && current === link.page ? "page" : undefined}
                className={linkClass}
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>

        <div className="mt-3 flex flex-col gap-2 border-t border-card-border pt-3 text-xs text-muted sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <p>© 2026 HeapHop. All rights reserved.</p>
          <nav aria-label="Legal and support links" className="flex flex-wrap items-center gap-1">
            {legalLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                aria-current={link.page && current === link.page ? "page" : undefined}
                className={"inline-flex min-h-10 items-center rounded px-2 text-xs transition-colors hover:text-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent " + focus}
              >
                {link.label}
              </a>
            ))}
            {supportLink && (
              <a href={supportLink.href} {...outside(supportLink.href)} className="inline-flex min-h-10 items-center rounded px-2 text-xs text-muted-foreground transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                {supportLink.label}
              </a>
            )}
          </nav>
        </div>
      </div>
    </footer>
  );
}
