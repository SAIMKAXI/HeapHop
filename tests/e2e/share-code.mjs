// The browser tests' copy of src/core/share-code.ts (tests/core/share-code.test.ts checks they agree).
export function shareCode(kind, id) {
  let hash = 0x811c9dc5;
  for (const ch of `${kind}:${id}`) {
    hash ^= ch.codePointAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, "0");
}
/** "/learn?v=…" for a lesson or example id. */
export const learnHref = (kind, id, base = "/learn") => `${base}?v=${shareCode(kind, id)}`;
