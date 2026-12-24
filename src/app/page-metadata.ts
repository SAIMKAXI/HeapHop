import type { Metadata } from "next";
import { SITE_URL } from "./site";

type PageMetadataInput = {
  title: string;
  description: string;
  path: string;
};

/** Consistent search and social-preview metadata for public HeapHop pages. */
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
    },
    twitter: {
      card: "summary",
      title: `${title} | HeapHop`,
      description,
    },
  };
}
