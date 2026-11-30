import { refreshPharmacyPrivatePass } from "@/lib/pharmacy/wallet-jobs";
import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { pharmacyMember, pharmacyRequest, pharmacyResponse, pharmacyRouteError } from "@/lib/pharmacy/access";
import { pharmacyMemberInput } from "@/lib/pharmacy/input";
import { hasPharmacyConsent } from "@/lib/pharmacy/consent";
import { consentFields, PharmacyError } from "@/lib/pharmacy/medications";
import { auditStaffConsent, staffConsentFields, staffConsentInput } from "@/lib/pharmacy/record-consent";

export async function POST(request: NextRequest) {
  try {
    const { body, cafe, cafeId, user } = await pharmacyRequest(request, true);
    const input = z.object({ member: pharmacyMemberInput, consent: staffConsentInput }).strict().safeParse(body);
    if (!input.success) return pharmacyResponse({ message: "Record the member’s written consent explicitly." }, 400);
    const scope = await pharmacyMember(cafeId, input.data.member);
    await prisma.$transaction(async tx => {
      const where = { cafeId_id: { cafeId, id: scope.customerId } };
      const customer = await tx.customer.findUniqueOrThrow({ where, select: { ...consentFields, birthday: true } });
      if (hasPharmacyConsent(customer) && customer.pharmacyIdentityVerifiedAt &&
        (customer.pharmacyWalletConsentAt || !input.data.consent.wallet)) {
        throw new PharmacyError("This consent is already recorded.", 409);
      }
      const data = staffConsentFields(customer.birthday, input.data.consent.wallet, input.data.consent.ageConfirmed);
      if (customer.pharmacyWalletConsentAt && hasPharmacyConsent(customer)) {
        data.pharmacyWalletConsentAt = customer.pharmacyWalletConsentAt;
      }
      await tx.customer.update({ where, data });
      await auditStaffConsent(tx, cafeId, user.id, scope.customerId, input.data.consent.wallet);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    refreshPharmacyPrivatePass(cafeId, scope.customerId, cafe.slug);
    return pharmacyResponse({ ok: true });
  } catch (error) { return pharmacyRouteError(error); }
}
