// The footer of every page that is read rather than used: what HeapHop is, the site's pages in
// three columns, and who made it.
import { ArrowUpRight } from "lucide-react";
import { secondaryButton } from "@/ui/styles";
import { EXTENSION_HREF, FOOTER_GROUPS, type SitePage } from "./links";
import { Logo } from "./logo";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const outside = (href: string) => (href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {});

export function SiteFooter({ current }: { current: SitePage }) {
  return (
    <footer data-site-footer className="relative border-t border-card-border bg-header px-5">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/60 to-transparent" />
      <div className="mx-auto grid max-w-6xl gap-x-8 gap-y-8 py-10 sm:py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <a href="/" aria-label="HeapHop home" className={`inline-flex min-h-10 items-center gap-2 rounded-lg text-lg font-bold tracking-tight ${focus}`}>
            <Logo size={28} />HeapHop
          </a>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">See what your C++ does in memory. Step through a program and watch the stack, the heap and every pointer change.</p>
          <a href={EXTENSION_HREF} {...outside(EXTENSION_HREF)} className={`${secondaryButton} mt-5 gap-1.5 ${focus}`}>Get it for VS Code <ArrowUpRight size={15} aria-hidden /></a>
        </div>
        <nav aria-label="Footer navigation" className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
          {FOOTER_GROUPS.map((group) => (
            <div key={group.title}>
              <h2 className="text-sm font-semibold">{group.title}</h2>
              <ul className="mt-2">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} {...outside(link.href)} aria-current={link.page && current === link.page ? "page" : undefined}
                      className={`inline-flex min-h-10 min-w-10 items-center rounded text-sm text-muted-foreground transition-colors hover:text-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent lg:min-h-8 ${focus}`}>
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-card-border py-5 text-xs text-muted">
        <p>© 2026 the HeapHop team. All rights reserved.</p>
        <p>Made by Cyber Security students at Air University</p>
      </div>
    </footer>
  );
}
