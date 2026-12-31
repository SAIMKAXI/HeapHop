// One choice in a row of filters above a list.
import type { ComponentProps } from "react";
import { smallButton } from "@/ui/styles";
import { cn } from "@/ui/utils";

export function Pill({ on, className, ...rest }: { on: boolean } & Omit<ComponentProps<"button">, "type" | "aria-pressed">) {
  return <button {...rest} type="button" aria-pressed={on}
    className={cn(smallButton, "min-h-10 lg:min-h-9", on ? "border-accent bg-accent/15 text-accent" : "text-muted-foreground", className)} />;
}
