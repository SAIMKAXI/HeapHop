// The look shared by buttons, cards and form fields. Change one here and it changes everywhere.
// Add page-specific classes after these: `${card} mt-4`.

/** A bordered box that stands off the page (.raised is in globals.css), without padding. */
export const panel = "raised rounded-2xl border-2 border-card-border bg-card";
/** For a panel that is a link: it rises and glows under the pointer. */
export const lift = "transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-accent/70 hover:shadow-[0_0_28px_-8px_var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:hover:translate-y-0";
/** A tinted square behind an icon that names a section. */
export const iconTile = "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent";
/** A panel with the usual padding. */
export const card = `${panel} p-5 sm:p-6`;

/** A bordered box inside a panel, without padding. */
export const innerBox = "rounded-xl border-2 border-card-border bg-background/40";

/** The heading of a page people work in. Pages that introduce something use a bigger one (PageFrame). */
export const pageTitle = "text-3xl font-bold tracking-tight";

/** A place in a side menu; add sideLinkOn for the open one and sideLinkOff for the others. */
export const sideLink = "flex min-h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent";
export const sideLinkOn = "bg-accent/15 font-semibold text-accent";
export const sideLinkOff = "text-muted-foreground hover:bg-card-border/40 hover:text-foreground";

/** A row of tabs, and one tab; add tabOn or tabOff. */
export const tabRow = "flex gap-1 overflow-x-auto border-b border-card-border";
export const tab = "flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-4";
export const tabOn = "border-accent text-foreground";
export const tabOff = "border-transparent text-muted-foreground hover:text-foreground";

/** The main action on a page. */
export const primaryButton = "inline-flex min-h-10 items-center justify-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90";
/** Any other action. */
export const secondaryButton = "inline-flex min-h-10 items-center justify-center rounded-full border border-card-border px-4 py-2 text-sm font-semibold hover:border-accent";
/** An action inside a list row. */
export const smallButton = "inline-flex min-h-9 items-center rounded-full border border-card-border px-3 py-1.5 text-xs font-semibold hover:border-accent";
/** Opens a confirmation for something that can't be undone. */
export const dangerButton = "inline-flex min-h-9 items-center rounded-full border border-danger/40 px-3 py-1.5 text-xs font-semibold text-danger hover:border-danger";
/** Confirms it. */
export const confirmDangerButton = "inline-flex min-h-9 w-full items-center justify-center rounded-full bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90";

/** An action shown only as an icon, for a row's "More" button. It needs an aria-label. */
export const iconButton = "inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-card-border text-muted-foreground hover:border-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent lg:size-9";

/** A box that opens over the page from a button (see Popover). Add its place, width and border colour.
    The empty space after it lets the page scroll far enough to clear a bar fixed to the bottom. */
export const floatingBox = "absolute z-20 rounded-xl border-2 bg-card shadow-xl after:pointer-events-none after:absolute after:left-0 after:top-full after:h-(--notice-bottom,0px) after:w-px";
/** One line of a menu inside a floating box. */
export const menuItem = "flex min-h-11 w-full cursor-pointer list-none items-center gap-2.5 rounded-lg px-3 text-left text-sm text-foreground transition-colors hover:bg-card-border/50 focus-visible:bg-card-border/50 focus-visible:outline-none lg:min-h-9";

/** A text input, select or textarea. */
export const field = "w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent";
/** A field that turns red when its value is refused (aria-invalid). */
export const validatedField = `${field} transition-colors aria-invalid:border-danger`;

/** A link inside running text. */
export const textLink = "font-semibold text-accent underline-offset-4 hover:underline";
