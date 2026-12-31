"use client";
// The frame of a workspace (the teacher's, the admin's). On a wide screen a sidebar lists its
// places; on phones and tablets the site header stays on top and the same places sit in a bar at
// the bottom, in reach of a thumb. The "create" button is in the same spot in both.
import { Plus, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { floatingBox, menuItem, primaryButton, sideLink, sideLinkOff, sideLinkOn } from "@/ui/styles";
import { ThemeToggle } from "@/ui/theme-toggle";
import { cn } from "@/ui/utils";
import { AppHeader } from "./app-header";
import { NAV_LINKS, type SitePage } from "./links";
import { Logo } from "./logo";
import { Popover } from "./popover";
import { ProfileMenu } from "./profile-menu";

export interface Place {
  section: string; href: string; label: string; Icon: LucideIcon;
  /** How many things wait there. */
  waiting?: number;
}
interface WorkspaceShellProps {
  /** The workspace's name, for screen readers, and its page in the site header. */
  label: string;
  page: SitePage;
  /** Four, two on each side of the create button on a phone. */
  places: Place[];
  /** What the create button makes: one link, or a menu of them. */
  create: { label: string; links: { href: string; label: string }[] };
  current?: string;
  /** Shown in the sidebar under the places. */
  sidebarExtra?: ReactNode;
  /** The widest the page's content may be. */
  width?: string;
  children: ReactNode;
}

const focusRing = "focus-visible:outline-2 focus-visible:outline-accent";

export function Waiting({ count, className, ...rest }: { count: number } & ComponentProps<"span">) {
  if (!count) return null;
  return <span {...rest} className={cn("rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-5 text-on-accent", className)}>{count}<span className="sr-only"> waiting</span></span>;
}

function CreateButton({ create, look, menu, children }: Pick<WorkspaceShellProps, "create"> & {
  look: string;
  /** Where the menu opens. */
  menu: string;
  children: ReactNode;
}) {
  if (create.links.length === 1) return <a href={create.links[0].href} className={look} data-create-link>{children}</a>;
  return <Popover className="relative" data-create-menu>
    <summary className={cn(look, "cursor-pointer list-none")}>{children}</summary>
    <div className={cn(floatingBox, "border-card-border p-1.5", menu)}>
      {create.links.map((item) => <a key={item.href} href={item.href} className={menuItem}
        // The link can lead to this very page, where it only scrolls.
        onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}>{item.label}</a>)}
    </div>
  </Popover>;
}

function Sidebar({ label, places, create, current, sidebarExtra }: WorkspaceShellProps) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-4 border-r border-card-border bg-header p-4 lg:flex" data-sidebar>
      <div className="flex items-center gap-1.5">
        <a href="/" className={cn("mr-auto flex min-h-10 items-center gap-2 rounded text-lg font-bold", focusRing)}><Logo />HeapHop</a>
        <ThemeToggle />
        <ProfileMenu />
      </div>
      <CreateButton create={create} look={cn(primaryButton, "w-full gap-2")} menu="inset-x-0 mt-2"><Plus size={16} aria-hidden /> {create.label}</CreateButton>
      <nav aria-label={label} className="min-h-0 flex-1 overflow-y-auto" data-side-nav>
        <ul className="space-y-1">
          {places.map(({ section, href, label: name, Icon, waiting = 0 }) => <li key={section}>
            <a href={href} data-nav-item={section} aria-current={current === section ? "page" : undefined} className={cn(sideLink, current === section ? sideLinkOn : sideLinkOff)}>
              <Icon size={16} aria-hidden />{name}
              <Waiting count={waiting} className="ml-auto" data-nav-pending />
            </a>
          </li>)}
        </ul>
        {sidebarExtra}
      </nav>
      <nav aria-label="Site" className="flex justify-between border-t border-card-border pt-3">
        {NAV_LINKS.map((link) => <a key={link.page} href={link.href} className={cn("rounded-full px-2.5 py-1.5 text-sm font-medium transition-colors", sideLinkOff, focusRing)}>{link.label}</a>)}
      </nav>
    </aside>
  );
}

function BottomBar({ label, places, create, marked }: Pick<WorkspaceShellProps, "label" | "places" | "create"> & { marked?: string }) {
  const cell = `flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${focusRing}`;
  const place = ({ section, href, label: name, Icon, waiting = 0 }: Place) => (
    <li key={section} className="relative min-w-0">
      <a href={href} aria-current={marked === section ? "page" : undefined} data-bottom-nav-item={section}
        className={cn(cell, marked === section ? "text-accent" : "text-muted-foreground")}>
        <Icon size={20} aria-hidden /><span>{name}</span>
      </a>
      <Waiting count={waiting} className="pointer-events-none absolute left-1/2 top-1 ml-1.5 leading-4" />
    </li>
  );
  return (
    <nav aria-label={label} className="fixed inset-x-0 bottom-0 z-30 border-t border-card-border bg-header pb-[env(safe-area-inset-bottom)] lg:hidden" data-bottom-nav>
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {places.slice(0, 2).map(place)}
        <li>
          <CreateButton create={create} look={cn(cell, "text-foreground")} menu="bottom-full left-1/2 mb-2 w-52 -translate-x-1/2">
            <span className="flex size-6 items-center justify-center rounded-full bg-accent text-on-accent"><Plus size={16} aria-hidden /></span>{create.label}
          </CreateButton>
        </li>
        {places.slice(2).map(place)}
      </ul>
    </nav>
  );
}

export function WorkspaceShell({ phoneCurrent, ...props }: WorkspaceShellProps & {
  /** The place marked in the bottom bar when the sidebar marks something under it instead. */
  phoneCurrent?: string;
} & { [data: `data-${string}`]: boolean | undefined }) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- sidebarExtra must not reach the <div>
  const { label, page, places, create, current, sidebarExtra, width = "max-w-6xl", children, ...rest } = props;
  return (
    // In-place messages float above the bottom bar, or at the right where they don't cover a form's
    // buttons (see InPlaceNotices); the space under the page lets it scroll clear of both.
    <div className="bg-background bg-[radial-gradient(60rem_26rem_at_85%_0,color-mix(in_srgb,var(--accent)_10%,transparent),transparent)] bg-no-repeat max-lg:[--notice-bottom:5rem] lg:flex lg:[--notice-side:flex-end]" {...rest}>
      <div className="lg:hidden"><AppHeader current={page} /></div>
      <Sidebar {...props} />
      <main className={cn("mx-auto min-h-dvh w-full min-w-0 flex-1 px-5 pb-28 pt-8 sm:pt-10 lg:px-8", width)}>{children}</main>
      <BottomBar label={label} places={places} create={create} marked={phoneCurrent ?? current} />
    </div>
  );
}
