import type { Metadata } from "next";
import { SITE_URL } from "./site";

// Next.js replaces a parent's whole openGraph/twitter object with the page's own, picture
// included, so the shared preview picture has to be named again here.
const PREVIEW_IMAGE = {
  width: 1200,
  height: 630,
  alt: "HeapHop: see what your C++ does to memory. A linked list with head and cur pointers, drawn node by node.",
};

type PageMetadataInput = {
  /** The page's own name; "| HeapHop" is added for it. */
  title: string;
  description: string;
  path: string;
};

/** Shared search and social-preview metadata for HeapHop application pages. */
export function pageMetadata({ title, description, path }: PageMetadataInput): Metadata {
  const url = new URL(path, SITE_URL).toString();

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "HeapHop",
      locale: "en",
      url,
      title: `${title} | HeapHop`,
      description,
      images: [{ url: "/opengraph-image.png", ...PREVIEW_IMAGE }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | HeapHop`,
      description,
      images: [{ url: "/twitter-image.png", ...PREVIEW_IMAGE }],
    },
  };
}
