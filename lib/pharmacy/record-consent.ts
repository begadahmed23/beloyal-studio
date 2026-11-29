import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { PHARMACY_CONSENT_VERSION, isEligibleForDirectPharmacyConsent } from "./consent";
import { PharmacyError, pharmacyAudit } from "./medications";

export const staffConsentInput = z.object({
  version: z.literal(PHARMACY_CONSENT_VERSION),
  processing: z.literal(true),
  wallet: z.boolean(),
}).strict();

export function staffConsentFields(birthday: Date, wallet: boolean) {
  if (!isEligibleForDirectPharmacyConsent(birthday)) {
    throw new PharmacyError("The pharmacy must verify guardian consent before recording medication consent for this member.", 400);
  }
  const now = new Date();
  return {
    pharmacyConsentAt: now, pharmacyConsentVersion: PHARMACY_CONSENT_VERSION,
    pharmacyConsentWithdrawnAt: null, pharmacyIdentityVerifiedAt: now,
    pharmacyWalletConsentAt: wallet ? now : null,
  };
}

export function auditStaffConsent(tx: Prisma.TransactionClient, cafeId: string, actorId: string, customerId: string, wallet: boolean) {
  return pharmacyAudit(tx, cafeId, actorId,
    wallet ? "WRITTEN_MEDICATION_AND_WALLET_CONSENT_VERIFIED" : "WRITTEN_MEDICATION_CONSENT_VERIFIED", customerId);
}
