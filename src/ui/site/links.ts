// The site's pages, for the header and the footer.
export type SitePage = "home" | "learn" | "editor" | "faq" | "about" | "privacy" | "terms" | "supported";

export const NAV_LINKS: { page: SitePage; href: string; label: string }[] = [
  { page: "learn", href: "/learn", label: "Learn" },
  { page: "editor", href: "/editor", label: "Editor" },
  { page: "about", href: "/about", label: "About" },
  { page: "faq", href: "/faq", label: "FAQ" },
];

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

export const FOOTER_LINKS: { page?: SitePage; href: string; label: string }[] = [
  ...NAV_LINKS,
  { page: "privacy", href: "/privacy", label: "Privacy" },
  { page: "terms", href: "/terms", label: "Terms" },
  { page: "supported", href: "/supported", label: "Supported C++" },
  { href: EXTENSION_HREF, label: "VS Code extension" },
];
