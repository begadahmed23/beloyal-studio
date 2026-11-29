import { refreshPharmacyPrivatePass } from "@/lib/pharmacy/wallet-jobs";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { pharmacyRequest, pharmacyResponse, pharmacyRouteError } from "@/lib/pharmacy/access";
import { cancelResolvedPharmacyJobs, pharmacyAudit } from "@/lib/pharmacy/medications";

export async function PATCH(request: NextRequest) {
  try {
    const { body, cafe, cafeId, user } = await pharmacyRequest(request);
    const input = z.object({ id: z.uuid() }).strict().safeParse(body);
    if (!input.success) return pharmacyResponse({ message: "Select a missing medication." }, 400);
    const customerId = await prisma.$transaction(async tx => {
      const row = await tx.pharmacyMissingMedication.findFirst({
        where: { id: input.data.id, cafeId }, select: { customerId: true, id: true },
      });
      if (!row) return null;
      const update = await tx.pharmacyMissingMedication.updateMany({
        where: { id: row.id, cafeId, resolvedAt: null },
        data: { resolvedAt: new Date(), resolution: "SUPPLIED" },
      });
      if (update.count) {
        await cancelResolvedPharmacyJobs(tx, { cafeId, customerId: row.customerId });
        await pharmacyAudit(tx, cafeId, user.id, "MEDICATION_SUPPLIED", row.customerId);
      }
      return row.customerId;
    });
    if (!customerId) return pharmacyResponse({ message: "Medication record not found." }, 404);
    refreshPharmacyPrivatePass(cafeId, customerId, cafe.slug);
    return pharmacyResponse({ ok: true });
  } catch (error) { return pharmacyRouteError(error); }
}
