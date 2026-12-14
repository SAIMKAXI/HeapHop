// Short codes for lesson and example links. The address shows ?v=k3x9q2a rather than
// ?lesson=reverse-a-list: the code says nothing to a reader, and editing it opens nothing unless
// it happens to be another real code. Codes are a 32-bit FNV-1a hash of "kind:id" in base 36, so
// the same lesson always has the same link and old links keep working after a deploy.
// tests/e2e/share-code.mjs repeats this function for the browser tests; a unit test keeps the two equal.

export type ShareKind = "lesson" | "example";

export function shareCode(kind: ShareKind, id: string): string {
  let hash = 0x811c9dc5;
  for (const ch of `${kind}:${id}`) {
    hash ^= ch.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, "0");
}

export const isShareCode = (value: unknown): value is string => typeof value === "string" && /^[0-9a-z]{7}$/.test(value);
