// The look shared by buttons, cards and form fields. Change one here and it changes everywhere.
// Add page-specific classes after these: `${card} mt-4`.

/** A bordered box, without padding. */
export const panel = "rounded-2xl border-2 border-card-border bg-card";
/** A panel with the usual padding. */
export const card = `${panel} p-5 sm:p-6`;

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

/** A text input, select or textarea. */
export const field = "w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent";
/** A field that turns red when its value is refused (aria-invalid). */
export const validatedField = `${field} transition-colors aria-invalid:border-danger`;

/** A link inside running text. */
export const textLink = "font-semibold text-accent underline-offset-4 hover:underline";
