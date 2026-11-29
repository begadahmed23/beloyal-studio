import { walletUpdatesEnabled } from "@/lib/wallet/config";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { pharmacyProcessingEnabled } from "@/lib/pharmacy/config";
import { decryptMedication, pharmacyAudit } from "@/lib/pharmacy/medications";
import MissingMedicationList from "@/components/pharmacy/MissingMedicationList";

export default async function MissingMedicationsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const access = await requireActiveCafe(await headers());
  if (!access.allowed) notFound();
  const { cafeId, cafe, user } = access.authData;
  if (!cafeId || cafe?.businessType !== "PHARMACY" || !pharmacyProcessingEnabled(cafe.slug) ||
    (user.role !== "CAFE_ADMIN" && (user.role !== "CASHIER" || !user.cashierLocationId))) notFound();

  const query = await searchParams;
  const showResolved = query.status === "resolved";
  const page = /^\d{1,4}$/.test(query.page ?? "") ? Math.max(1, Number(query.page)) : 1;
  const size = 25;
  const rows = await prisma.$transaction(async tx => {
    const records = await tx.pharmacyMissingMedication.findMany({
      where: { cafeId, resolvedAt: showResolved ? { not: null } : null },
      orderBy: [{ recordedAt: "desc" }, { id: "desc" }], skip: (page - 1) * size, take: size + 1,
      include: { medication: { select: { customer: { select: { name: true, phone: true, memberNumber: true } } } } },
    });
    await pharmacyAudit(tx, cafeId, user.id, "MISSING_LIST_READ");
    return records.slice(0, size).map(row => ({
      id: row.id, customer: row.medication.customer,
      name: decryptMedication(row.encryptedName, { cafeId, customerId: row.customerId, id: row.medicationId }),
      recordedAt: row.recordedAt.toISOString(), resolvedAt: row.resolvedAt?.toISOString(), resolution: row.resolution,
      hasNext: records.length > size,
    }));
  });

  return <MissingMedicationList rows={rows} showResolved={showResolved} page={page}
    timezone={cafe.timezone} showStaffPass={user.role === "CAFE_ADMIN" && user.cafeId === cafeId && walletUpdatesEnabled()} />;
}
