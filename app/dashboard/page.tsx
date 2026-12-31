import SalonBirthdays from "@/components/dashboard/SalonBirthdays";
import { salonBirthdays } from "@/lib/business/salon-birthdays";
import Hybrid from "@/components/hybrid/Hybrid";
import { headers } from "next/headers";
import DashboardHome from "@/components/dashboard/DashboardHome";
import MissingMedicationList from "@/components/pharmacy/MissingMedicationList";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { pharmacyProcessingEnabled } from "@/lib/pharmacy/config";
import { readMissingMedications } from "@/lib/pharmacy/missing-list";

export default async function DashboardPage() {
  const access = await requireActiveCafe(await headers());
  if (!access.allowed) return <DashboardHome />;
  const { cafe, cafeId, user } = access.authData;
  if (cafeId && (cafe?.slug === "rony-el-soury" || cafe?.slug === "point") && cafe.loyaltyMode === "POINTS" &&
      (user.role === "CAFE_ADMIN" || (user.role === "CASHIER" && user.cashierLocationId))) {
    const rows = await salonBirthdays(cafeId, cafe.timezone, user.role === "CASHIER" ? user.cashierLocationId : null);
    return <DashboardHome birthdays={<SalonBirthdays rows={rows} />} />;
  }
  if(cafe?.loyaltyMode==="HYBRID") return <Hybrid scanner={user.role==="CASHIER"}/>;
  if (!cafeId || cafe?.businessType !== "PHARMACY" || !pharmacyProcessingEnabled(cafe.slug) ||
    (user.role !== "CAFE_ADMIN" && (user.role !== "CASHIER" || !user.cashierLocationId))) {
    return <DashboardHome />;
  }
  const rows = await readMissingMedications(cafeId, user.id, { size: 5 });
  return <DashboardHome missingMedications={<MissingMedicationList rows={rows} showResolved={false} page={1}
    timezone={cafe.timezone} showStaffPass={false} overview />} />;
}
