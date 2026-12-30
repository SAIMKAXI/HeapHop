import { COUNTRIES } from "../shared/countries";
import type { University } from "../ui/auth/university-search";

const DIRECTORY_URL = "https://universities.hipolabs.com/search";
const CACHE_SECONDS = 60 * 60 * 24;
const SAFE_NAME = /^[^<>{}[\]\x60$\\\u0000-\u001f\u007f]{2,120}$/;

type DirectoryRecord = {
  name?: unknown;
  alpha_two_code?: unknown;
};

type CachedRequestInit = RequestInit & { next?: { revalidate?: number } };
type Fetcher = (input: string, init?: CachedRequestInit) => Promise<Response>;

// The directory uses a few legacy country labels rather than current ISO display names.
const DIRECTORY_COUNTRY_NAMES: Record<string, string> = {
  CD: "Democratic Republic of the Congo",
  CI: "Ivory Coast",
  CZ: "Czech Republic",
  MK: "Macedonia",
  SZ: "Swaziland",
  TL: "East Timor",
  TR: "Turkiye",
};

function safeUniversityName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").replace(/\s+/g, " ").trim();
  return SAFE_NAME.test(name) ? name : null;
}

/**
 * Loads the public global directory for one ISO country.
 * Only the selected country's names are returned; the upstream domains and URLs are discarded.
 * The fetch is cached for one day by Next.js, and callers can inject a fetcher for tests.
 */
export async function listInternationalUniversities(
  countryCode: string,
  fetcher: Fetcher = fetch,
): Promise<University[]> {
  const code = countryCode.trim().toUpperCase();
  const country = COUNTRIES.find((item) => item.code === code);
  if (!country || code === "PK") return [];

  const countryName = DIRECTORY_COUNTRY_NAMES[code] ?? country.name;
  const url = new URL(DIRECTORY_URL);
  url.searchParams.set("country", countryName);

  const response = await fetcher(url.toString(), {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
    next: { revalidate: CACHE_SECONDS },
  });
  if (!response.ok) throw new Error(`University directory returned ${response.status}.`);

  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) throw new Error("University directory returned an invalid response.");

  const names = new Map<string, string>();
  for (const item of payload as DirectoryRecord[]) {
    if (typeof item.alpha_two_code !== "string" || item.alpha_two_code.toUpperCase() !== code) continue;
    const name = safeUniversityName(item.name);
    if (!name) continue;
    const key = name.toLocaleLowerCase();
    if (key && !names.has(key)) names.set(key, name);
  }

  return [...names.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((name, index) => ({ id: index + 1, name, aliases: [] }));
}
