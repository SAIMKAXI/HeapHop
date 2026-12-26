// Finding a lesson or file in the teacher's library: search, filters and order.
export type LibrarySharing = "all" | "shared" | "private";
export type LibrarySort = "newest" | "title";

export interface LibraryItem {
  title: string;
  /** Everything else the search looks in. */
  text: string;
  topic: string | null;
  shared: boolean;
  /** When it was last changed or added, as an ISO time. */
  changedAt: string;
}

export interface LibraryFilter { query: string; sharing: LibrarySharing; topic: string; sort: LibrarySort }

export const EVERYTHING: LibraryFilter = { query: "", sharing: "all", topic: "", sort: "newest" };

/** The items that match, in the chosen order. Every word of the query must appear somewhere. */
export function filterLibrary<T extends LibraryItem>(items: readonly T[], { query, sharing, topic, sort }: LibraryFilter): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return items
    .filter((item) => (sharing === "all" || item.shared === (sharing === "shared")) && (!topic || item.topic === topic))
    .filter((item) => {
      const text = `${item.title} ${item.text}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => sort === "title" ? a.title.localeCompare(b.title) : b.changedAt.localeCompare(a.changedAt));
}
