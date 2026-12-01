import type { NextRequest } from "next/server";
import { z } from "zod";
import { pharmacyRequest, pharmacyResponse, pharmacyRouteError } from "@/lib/pharmacy/access";
import { searchMedicationCatalogue } from "@/lib/pharmacy/catalogue";
import { medicationCatalogueName } from "@/lib/pharmacy/catalogue-name";

const query = z.object({ query: z.string() }).strict();

export async function POST(request: NextRequest) {
  try {
    const { body, cafeId } = await pharmacyRequest(request, false, 1024);
    const input = query.safeParse(body);
    const entry = input.success ? medicationCatalogueName(input.data.query) : null;
    if (!entry) return pharmacyResponse({ message: "Enter a valid medication name." }, 400);
    if (entry.key.length < 2) return pharmacyResponse({ names: [] });
    const matches = await searchMedicationCatalogue(cafeId, entry.key);
    return pharmacyResponse({ names: matches.map(match => match.name) });
  } catch (error) {
    return pharmacyRouteError(error);
  }
}
