"use client";
// Removes the one-time notice token (?n=…) from the address a few seconds after the page has
// shown its message, through the router so later background refreshes keep the clean address.
// A reload or a copied link then doesn't repeat the message.
import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function ForgetNotice({ afterMs = 6000 }: { afterMs?: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const token = params.get("n");
  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      const rest = new URLSearchParams(params.toString());
      rest.delete("n");
      const query = rest.toString();
      router.replace(pathname + (query ? `?${query}` : ""), { scroll: false });
    }, afterMs);
    return () => window.clearTimeout(timer);
  }, [token, params, pathname, router, afterMs]);
  return null;
}
