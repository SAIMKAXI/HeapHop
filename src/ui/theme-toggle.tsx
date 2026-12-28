"use client";

import { Moon, Sun } from "lucide-react";
import { toggleTheme, useLightTheme } from "@/ui/theme";

export function ThemeToggle() {
  const light = useLightTheme();
  const label = light ? "Switch to dark mode" : "Switch to light mode";
  return (
    <button
      type="button"
      data-theme-toggle
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-card-border/80 text-muted-foreground transition-colors hover:border-accent hover:bg-card-border/25 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-8 lg:w-8"
    >
      {light ? <Moon size={16} aria-hidden /> : <Sun size={16} aria-hidden />}
    </button>
  );
}
