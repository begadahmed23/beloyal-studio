import { walletUpdatesEnabled } from "@/lib/wallet/config";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { pharmacyProcessingEnabled } from "@/lib/pharmacy/config";
import { readMissingMedications } from "@/lib/pharmacy/missing-list";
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
  const rows = await readMissingMedications(cafeId, user.id, { showResolved, page });

  return <MissingMedicationList rows={rows} showResolved={showResolved} page={page}
    timezone={cafe.timezone} showStaffPass={user.role === "CAFE_ADMIN" && user.cafeId === cafeId && walletUpdatesEnabled()} />;
}
