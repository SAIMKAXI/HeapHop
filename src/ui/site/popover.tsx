"use client";
// A <details> whose contents float over the page: it closes on a click elsewhere or on Escape,
// which a plain <details> does not do.
import { useEffect, useRef, type ComponentProps } from "react";

export function Popover(props: ComponentProps<"details">) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (box.current?.open && !box.current.contains(event.target as Node)) box.current.open = false;
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !box.current?.open) return;
      box.current.open = false;
      box.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", keys);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", keys); };
  }, []);
  return <details ref={box} {...props} />;
}
