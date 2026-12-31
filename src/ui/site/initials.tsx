// A student's initials in a round badge, so a list of names is quicker to scan.
export function Initials({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((word) => [...word][0] ?? "").join("");
  return <span aria-hidden data-initials={letters.toUpperCase()}
    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent before:content-[attr(data-initials)]" />;
}
