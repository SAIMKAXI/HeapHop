// The site's pages, for the header and the footer.
export type SitePage = "classroom" | "teacher" | "admin" | "home" | "learn" | "editor" | "faq" | "about" | "privacy" | "terms" | "supported";

export const NAV_LINKS: { page: SitePage; href: string; label: string }[] = [
  { page: "learn", href: "/learn", label: "Learn" },
  { page: "editor", href: "/editor", label: "Editor" },
  { page: "about", href: "/about", label: "About" },
  { page: "faq", href: "/faq", label: "FAQ" },
];

/** The header's links: a student also gets Classroom, a teacher their workspace and an admin Admin, right after the Editor. */
export function navLinksFor(visitor: { teacher: boolean; student: boolean; admin: boolean } | null): typeof NAV_LINKS {
  const own: typeof NAV_LINKS = visitor?.teacher ? [{ page: "teacher", href: "/teacher", label: "Workspace" }]
    : visitor?.admin ? [{ page: "admin", href: "/admin", label: "Admin" }]
    : visitor?.student ? [{ page: "classroom", href: "/classroom", label: "Classroom" }]
    : [];
  return [...NAV_LINKS.slice(0, 2), ...own, ...NAV_LINKS.slice(2)];
}

/** HeapHop for VS Code on the Visual Studio Marketplace. */
export const EXTENSION_HREF = "https://marketplace.visualstudio.com/items?itemName=heaphop.heaphop";

/** Where support and account questions go (deletion, a disabled account, anything else). */
export const SUPPORT_EMAIL = "heaphop.support@gmail.com";

/** A mailto: link to support with the subject (and body) already written. */
export function supportMailto(subject: string, body?: string): string {
  const q = [`subject=${encodeURIComponent(subject)}`, ...(body ? [`body=${encodeURIComponent(body)}`] : [])].join("&");
  return `mailto:${SUPPORT_EMAIL}?${q}`;
}

/**
 * The same email as a Gmail "compose" page. A mailto: link only works when the computer has an
 * email app set up; on many students' computers it just opens an empty browser window. Gmail in
 * the browser works for anyone with a Google account (it asks them to sign in first if needed).
 */
export function gmailComposeUrl(mailto: string): string {
  const url = new URL(mailto);
  const q = new URLSearchParams({ view: "cm", fs: "1", to: decodeURIComponent(url.pathname) });
  const subject = url.searchParams.get("subject");
  const body = url.searchParams.get("body");
  if (subject) q.set("su", subject);
  if (body) q.set("body", body);
  return `https://mail.google.com/mail/?${q}`;
}

interface FooterLink { page?: SitePage; href: string; label: string }
/** The footer's columns. */
export const FOOTER_GROUPS: { title: string; links: FooterLink[] }[] = [
  { title: "Product", links: [
    { page: "learn", href: "/learn", label: "Learn" },
    { page: "editor", href: "/editor", label: "Editor" },
    { page: "supported", href: "/supported", label: "Supported C++" },
  ] },
  { title: "Help", links: [
    { page: "faq", href: "/faq", label: "FAQ" },
    { href: gmailComposeUrl(supportMailto("HeapHop support")), label: "Email support" },
  ] },
  { title: "HeapHop", links: [
    { page: "about", href: "/about", label: "About" },
    { page: "privacy", href: "/privacy", label: "Privacy" },
    { page: "terms", href: "/terms", label: "Terms" },
  ] },
];
