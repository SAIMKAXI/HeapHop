import type { Metadata } from "next";
import { AppHeader } from "@/ui/site/app-header";

export const metadata: Metadata = { title: "Try again in a moment", robots: { index: false, follow: false } };

// Shown (with status 503) when the proxy could not read the visitor's account status. The
// session is kept, so reloading works as soon as the service answers again.
export default function Unavailable() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader />
      <main className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center" data-unavailable>
        <p className="font-mono text-sm text-accent">503 · try again</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">We couldn&apos;t check your account just now.</h1>
        <p className="mt-3 max-w-md text-muted-foreground">This is usually a brief network problem. You are still signed in. Reload the page in a few seconds.</p>
        <a href="" className="mt-6 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:opacity-90">Reload</a>
      </main>
    </div>
  );
}
