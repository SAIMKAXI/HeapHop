"use client";
// A form's submit button that switches itself off while the form is being sent, so a double-click
// can't send it twice. Use it inside any <form action={serverAction}>.
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/ui/utils";

export function SubmitButton({ pendingLabel, className, children, ...rest }: Omit<ComponentProps<"button">, "type" | "disabled"> & {
  /** What the button says while the form is being sent; the same words when left out. */
  pendingLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button {...rest} type="submit" disabled={pending} className={cn(className, "disabled:cursor-wait disabled:opacity-50")}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
