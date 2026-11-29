import { prisma } from "@/lib/prisma";
import { decryptMedication, pharmacyAudit } from "./medications";

export async function readMissingMedications(cafeId: string, actorId: string, { showResolved = false, page = 1, size = 25 } = {}) {
  return prisma.$transaction(async tx => {
    const records = await tx.pharmacyMissingMedication.findMany({
      where: { cafeId, resolvedAt: showResolved ? { not: null } : null },
      orderBy: [{ recordedAt: "desc" }, { id: "desc" }], skip: (page - 1) * size, take: size + 1,
      include: { medication: { select: { customer: { select: { name: true, phone: true, memberNumber: true } } } } },
    });
    await pharmacyAudit(tx, cafeId, actorId, "MISSING_LIST_READ");
    return records.slice(0, size).map(row => ({
      id: row.id, customer: row.medication.customer,
      name: decryptMedication(row.encryptedName, { cafeId, customerId: row.customerId, id: row.medicationId }),
      recordedAt: row.recordedAt.toISOString(), resolvedAt: row.resolvedAt?.toISOString(), resolution: row.resolution,
      hasNext: records.length > size,
    }));
  });

}
