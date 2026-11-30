import { createHash, randomBytes, randomUUID } from "node:crypto";
import { walletUpdatesEnabled } from "@/lib/wallet/config";
import { pharmacyNamedAppleEnabled } from "./config";

export const customerPrefix = "pharmacy-member-";
export const walletEnrollmentSeconds = 600;
export const walletHandoffSeconds = 24 * 60 * 60;
export const walletSignupEnrollmentSeconds = 30 * 24 * 60 * 60;

export function pharmacyWalletEnrollmentEnabled(business: { businessType: string; slug: string } | null) {
  return business?.businessType === "PHARMACY" && pharmacyNamedAppleEnabled(business.slug) && walletUpdatesEnabled();
}

export function hashWalletClaim(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export const walletPairingCookie = "__Host-beloyal_pharmacy_pairing";
export const walletPairingCodePattern = /^[a-f0-9]{16}$/;

export function walletPairingCode(secret: string) {
  return hashWalletClaim(secret).slice(0, 16);
}

export function hashWalletPairingCode(code: string) {
  return hashWalletClaim(`pharmacy-apple-wallet-pairing:${code}`);
}

export function hashWalletSignupClaim(secret: string) {
  return hashWalletClaim(`pharmacy-apple-wallet-signup:${secret}`);
}

export function hashWalletHandoff(secret: string) {
  return hashWalletClaim(`pharmacy-apple-wallet-handoff:${secret}`);
}

export function createWalletEnrollment(pairingCode?: string, handoff = false) {
  const secret = randomBytes(32).toString("hex");
  return {
    secret,
    pass: { serial: `${customerPrefix}${randomUUID()}`, claimHash: pairingCode ? hashWalletPairingCode(pairingCode) : handoff ? hashWalletHandoff(secret) : hashWalletSignupClaim(secret),
      claimUntil: new Date(Date.now() + (pairingCode ? walletEnrollmentSeconds : handoff ? walletHandoffSeconds : walletSignupEnrollmentSeconds) * 1000), noticeIds: [] as string[] },
  };
}

export function walletEnrollmentCookie(publicToken: string) {
  return `beloyal_pharmacy_wallet_${publicToken}`;
}
