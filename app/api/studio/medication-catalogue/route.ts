import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/require-auth";
import { pharmacyJsonBody, pharmacyResponse, pharmacyRouteError } from "@/lib/pharmacy/access";
import { reviewMedicationCatalogue } from "@/lib/pharmacy/catalogue";
import { medicationCatalogueName, medicationNameMaxLength } from "@/lib/pharmacy/catalogue-name";
import { prisma } from "@/lib/prisma";

const key = z.string().min(1).max(medicationNameMaxLength);
const review = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), key }).strict(),
  z.object({ action: z.literal("delete"), key }).strict(),
  z.object({ action: z.literal("merge"), key, target: key }).strict(),
]);

export async function GET(request: NextRequest) {
  try {
    if (!(await requireAuth(request.headers))?.isSuperAdmin) return pharmacyResponse({ message: "Super Admin access required." }, 403);
    const rawQuery = request.nextUrl.searchParams.get("q") ?? "";
    const query = rawQuery ? medicationCatalogueName(rawQuery) : null;
    if (rawQuery && !query) return pharmacyResponse({ message: "Enter a valid medication name." }, 400);
    const entries = await prisma.medicationCatalogueEntry.findMany({
      where: { mergedInto: null, ...(query ? { key: { startsWith: query.key.replaceAll("%", "\\%") } } : { approvedName: null }) },
      orderBy: [{ createdAt: "asc" }, { key: "asc" }],
      take: 50,
      select: { key: true, approvedName: true, submissions: { select: { name: true }, orderBy: [{ createdAt: "asc" }, { name: "asc" }], take: 1 } },
    });
    return pharmacyResponse({ entries: entries.map(entry => ({
      key: entry.key, name: entry.approvedName ?? entry.submissions[0]?.name ?? entry.key, approved: Boolean(entry.approvedName),
    })) });
  } catch (error) {
    return pharmacyRouteError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await requireAuth(request.headers))?.isSuperAdmin) return pharmacyResponse({ message: "Super Admin access required." }, 403);
    const input = review.safeParse(await pharmacyJsonBody(request, 2048));
    if (!input.success) return pharmacyResponse({ message: "Invalid catalogue action." }, 400);
    if (input.data.action === "merge") {
      const target = medicationCatalogueName(input.data.target);
      if (!target) return pharmacyResponse({ message: "Enter a valid approved medication name." }, 400);
      await reviewMedicationCatalogue({ ...input.data, target: target.key });
    } else {
      await reviewMedicationCatalogue(input.data);
    }
    return pharmacyResponse({ ok: true });
  } catch (error) {
    return pharmacyRouteError(error);
  }
}
