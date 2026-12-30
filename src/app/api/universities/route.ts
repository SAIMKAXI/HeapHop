import { NextResponse } from "next/server";
import { COUNTRY_CODES } from "@/shared/countries";
import { listInternationalUniversities } from "@/server/global-universities";

// The selected-country response is lightweight and can be shared by visitors.
export const revalidate = 86_400;

export async function GET(request: Request) {
  const countryCode = new URL(request.url).searchParams.get("country")?.trim().toUpperCase() ?? "";
  if (!COUNTRY_CODES.has(countryCode) || countryCode === "PK") {
    return NextResponse.json({ error: "Choose a supported country." }, { status: 400 });
  }

  try {
    const universities = await listInternationalUniversities(countryCode);
    return NextResponse.json(
      { universities },
      { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } },
    );
  } catch {
    // The form still accepts a manually entered institution when the public directory is down.
    return NextResponse.json(
      { universities: [], unavailable: true },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
