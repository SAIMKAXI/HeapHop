"use client";
import { describeExpiry } from "@/core/classrooms";
import { useReaderTimeZone } from "@/ui/site/local-time";

/** When a join code stops working, in the teacher's own time zone. */
export function CodeExpiry({ expiresAt }: { expiresAt: string | null }) {
  const zone = useReaderTimeZone();
  return <span suppressHydrationWarning>{describeExpiry(expiresAt, undefined, zone)}</span>;
}
