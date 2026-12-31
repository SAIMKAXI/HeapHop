"use client";

// Shared navigation for the website and app screens. Below desktop width, page and account
// links move into MobileMenu; account state and all existing destinations stay unchanged.
import { ChevronLeft } from "lucide-react";
import { ThemeToggle } from "@/ui/theme-toggle";
import { cn } from "@/ui/utils";
import { Logo } from "./logo";
import { NAV_LINKS, navLinksFor, type SitePage } from "./links";
import { MobileMenu } from "./mobile-menu";
import { ProfileMenu } from "./profile-menu";
import { useOnWebsite, useSession } from "./website";

interface AppHeaderProps {
  /** The page being shown, marked in the navigation. */
  current?: SitePage;
  onBack?: () => void;
  /** Where the back button goes, in words. */
  backLabel?: string;
  /** Hide account controls on flows that must not reuse the current browser session. */
  showSessionControls?: boolean;
  /** Hide site navigation on dedicated activation and recovery screens. */
  showNavigation?: boolean;
}

const loginLink = "inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent";
const signupLink = "inline-flex min-h-10 items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold text-on-accent shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function AppHeader({
  current,
  onBack,
  backLabel = "Back",
  showSessionControls = true,
  showNavigation = true,
}: AppHeaderProps) {
  const onWebsite = useOnWebsite();
  const session = useSession();
  const links = navLinksFor(showSessionControls ? session : null);
  const crowded = !!onBack && links.length > NAV_LINKS.length;
  const name = (
    <span className="flex items-center gap-2.5 text-lg font-bold tracking-tight sm:text-xl">
      <Logo size={36} />
      <span className={onBack ? "max-[767px]:sr-only" : undefined}>HeapHop</span>
    </span>
  );

  return (
    <header className="relative z-30 border-b border-card-border bg-header">
      <div className="mx-auto flex min-h-14 w-full max-w-[1440px] items-center justify-between gap-2 px-3 py-1.5 sm:grid sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-3 sm:px-6 sm:py-0 lg:min-h-[76px] lg:px-8">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          {onBack && (
            <button
              type="button"
              data-back
              onClick={onBack}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-card-border bg-card px-3 text-sm font-medium text-muted-foreground transition-colors hover:border-accent hover:bg-accent/10 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
            >
              <ChevronLeft size={14} aria-hidden />
              {backLabel}
            </button>
          )}
          {onWebsite ? (
            <a
              href="/"
              data-home-link
              className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-accent"
              aria-label={onBack ? "HeapHop home" : undefined}
            >
              {name}
            </a>
          ) : name}
          {onWebsite && showNavigation && (
            <span aria-hidden className="hidden h-8 w-px shrink-0 bg-card-border lg:block" />
          )}
        </div>

        {onWebsite && showNavigation ? (
          <nav aria-label="Site" className="hidden self-stretch items-stretch justify-center gap-1 sm:flex">
            {links.map((link) => (
              <a
                key={link.page}
                href={link.href}
                aria-current={current === link.page ? "page" : undefined}
                className={cn(
                  crowded && (link.page === "about" || link.page === "faq") && "max-lg:hidden",
                  "relative inline-flex min-h-10 min-w-10 self-stretch items-center justify-center px-1.5 text-sm font-semibold transition-colors focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-accent lg:px-3",
                  current === link.page
                    ? "text-foreground after:absolute after:inset-x-3 after:bottom-[-1px] after:h-[3px] after:rounded-full after:bg-accent"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {link.label}
              </a>
            ))}
          </nav>
        ) : <span aria-hidden />}

        <div className="flex min-w-0 items-center justify-end gap-2 sm:gap-3">
          {onWebsite && showSessionControls && (
            session ? (
              <ProfileMenu admin={session.admin} student={session.student} />
            ) : (
              <div className="hidden items-center gap-2 lg:flex">
                <a href="/login" className={loginLink} data-login-link>Log in</a>
                <a href="/signup" className={signupLink} data-signup-link>Sign up</a>
              </div>
            )
          )}
          {onWebsite && showSessionControls && (
            <span aria-hidden className="hidden h-8 w-px bg-card-border lg:block" />
          )}
          <ThemeToggle />
          {onWebsite && showSessionControls && (
            <MobileMenu current={current} links={links} signedIn={!!session} />
          )}
        </div>
      </div>
    </header>
  );
}
