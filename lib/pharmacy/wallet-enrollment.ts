import { createHash, randomBytes, randomUUID } from "node:crypto";
import { walletUpdatesEnabled } from "@/lib/wallet/config";
import { pharmacyNamedAppleEnabled } from "./config";

export const customerPrefix = "pharmacy-member-";
export const walletEnrollmentSeconds = 600;

export function pharmacyWalletEnrollmentEnabled(business: { businessType: string; slug: string } | null) {
  return business?.businessType === "PHARMACY" && pharmacyNamedAppleEnabled(business.slug) && walletUpdatesEnabled();
}

export function hashWalletClaim(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createWalletEnrollment() {
  const secret = randomBytes(32).toString("hex");
  return {
    secret,
    pass: { serial: `${customerPrefix}${randomUUID()}`, claimHash: hashWalletClaim(secret),
      claimUntil: new Date(Date.now() + walletEnrollmentSeconds * 1000), noticeIds: [] as string[] },
  };
}

export function walletEnrollmentCookie(publicToken: string) {
  return `beloyal_pharmacy_wallet_${publicToken}`;
}
