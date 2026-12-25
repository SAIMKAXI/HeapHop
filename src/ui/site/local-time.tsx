"use client";
// Dates and times in the reader's own time zone. The server doesn't know that zone, so the page
// arrives with UTC (and says so) and switches to local time as soon as it runs in the browser.
import { useSyncExternalStore } from "react";
import { formatDate, formatDateTime } from "@/core/local-time";

const never = () => () => {};

/** "UTC" on the server and during hydration, then undefined, which means the reader's own zone. */
export function useReaderTimeZone(): string | undefined {
  return useSyncExternalStore(never, () => undefined, () => "UTC");
}

export function LocalDate({ iso }: { iso: string }) {
  const zone = useReaderTimeZone();
  return <time dateTime={iso} suppressHydrationWarning>{formatDate(iso, zone)}</time>;
}

export function LocalDateTime({ iso }: { iso: string }) {
  const zone = useReaderTimeZone();
  return <time dateTime={iso} suppressHydrationWarning>{formatDateTime(iso, zone)}</time>;
}
