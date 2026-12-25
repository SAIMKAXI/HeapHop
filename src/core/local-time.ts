// Dates as the pages write them: "25 Dec 2026", or "25 Dec 2026, 20:00 GMT+5" with the time.
// Without a time zone they use the machine's own, which on the server is not the reader's:
// pages show them through src/ui/site/local-time.tsx.

export function formatDate(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone });
}

/** Names the time zone too, so the time can't be misread. */
export function formatDateTime(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short", timeZone,
  });
}
