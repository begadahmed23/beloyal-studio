import { ALMA_CAFE_ID, ALMA_MEDICATION_DESIGN_VERSION } from "./alma";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { walletPassTypeForBusiness } from "@/lib/wallet/config";
import { pharmacyNamedAppleEnabled, pharmacyProcessingEnabled } from "./config";
import { consentFields } from "./medications";

import { customerPrefix } from "./wallet-enrollment";
export { customerPrefix } from "./wallet-enrollment";
const PHARMACY_CUSTOMER_DESIGN_VERSION = Date.UTC(2026, 10, 30, 21, 28);
export const staffPrefix = "pharmacy-staff-";
export const isPharmacyAppleSerial = (id: string) => id.startsWith(customerPrefix) || id.startsWith(staffPrefix);

const cafe = {
  id: true, name: true, slug: true, businessType: true, isActive: true,
  subscriptionStatus: true, trialEndsAt: true, subscriptionEndsAt: true,
  theme: true, primaryColor: true, secondaryColor: true, backgroundColor: true,
  logoUrl: true, rewardTarget: true, rewardName: true, updatedAt: true,
} as const;

export function pharmacyAccountActive(business: {
  isActive: boolean; businessType: string; subscriptionStatus: string;
  trialEndsAt: Date | null; subscriptionEndsAt: Date | null; slug: string;
}) {
  const endsAt = business.subscriptionStatus === "TRIAL" ? business.trialEndsAt :
    business.subscriptionStatus === "ACTIVE" ? business.subscriptionEndsAt : null;
  return business.isActive && business.businessType === "PHARMACY" && Boolean(endsAt && endsAt.getTime() > Date.now()) &&
    pharmacyProcessingEnabled(business.slug);
}

const memberFields = {
  ...consentFields, id: true, publicToken: true, memberNumber: true, name: true, stamps: true,
  rewardEarnedAt: true, updatedAt: true, marketingConsentAt: true, marketingWithdrawnAt: true, pharmacyAppleReplacedAt: true, cafe: { select: cafe },
} as const;

export async function findPrivatePharmacyPass(serial: string, type?: string, db: Prisma.TransactionClient = prisma, allowUnclaimed = false) {
  if (serial.startsWith(customerPrefix)) {
    const pass = await db.pharmacyCustomerPass.findUnique({
      where: { serial }, include: { customer: { select: memberFields } },
    });
    if (!pass || (!allowUnclaimed && pass.claimHash) || !pass.customer.publicToken || !pharmacyAccountActive(pass.customer.cafe) || !pharmacyNamedAppleEnabled(pass.customer.cafe.slug) ||
      (type && !walletPassTypeForBusiness(type, pass.customer.cafe.slug))) return null;
    return { kind: "customer" as const, serial, pass, version: Math.max(pass.cafeId === ALMA_CAFE_ID ? ALMA_MEDICATION_DESIGN_VERSION : PHARMACY_CUSTOMER_DESIGN_VERSION, pass.updatedAt.getTime(),
      pass.customer.updatedAt.getTime(), pass.customer.cafe.updatedAt.getTime()) };
  }
  if (!serial.startsWith(staffPrefix)) return null;
  const pass = await db.pharmacyStaffPass.findUnique({ where: { serial }, include: { cafe: { select: cafe } } });
  if (!pass || !pharmacyAccountActive(pass.cafe) || (type && !walletPassTypeForBusiness(type, pass.cafe.slug))) return null;
  const owner = await db.user.findFirst({
    where: { id: pass.ownerId, cafeId: pass.cafeId, role: "CAFE_ADMIN", isEnabled: true },
    select: { id: true },
  });
  if (!owner) return null;
  return { kind: "staff" as const, serial, pass, version: Math.max(pass.updatedAt.getTime(), pass.cafe.updatedAt.getTime()) };
}
