export const PHARMACY_CONSENT_VERSION = "pharmacy-medications-wallet-v1";

export const PHARMACY_PROCESSING_CONSENT_TEXT = {
  en: "I agree that authorized pharmacy staff may record my monthly medication names and track which items are unavailable. I can withdraw this consent by contacting the pharmacy.",
  ar: "أوافق على أن يسجّل موظفو الصيدلية المخوّلون أسماء أدويتي الشهرية ويتابعوا الأدوية غير المتوفرة. يمكنني سحب موافقتي بالتواصل مع الصيدلية.",
};

export const PHARMACY_WALLET_CONSENT_TEXT = {
  en: "I agree to receive Wallet updates when medication is unavailable. A verified Apple Wallet pass shows my monthly medications and missing items. Medication names may appear on the lock screen and anyone with access to my device may see them. Google Wallet updates use a generic message. I can withdraw this consent by contacting the pharmacy.",
  ar: "أوافق على تلقي تحديثات عبر المحفظة عند عدم توفر دواء. تعرض بطاقة Apple Wallet الموثّقة أدويتي الشهرية والأدوية غير المتوفرة. قد تظهر أسماء الأدوية على شاشة القفل ويراها أي شخص يمكنه الوصول إلى جهازي. يعرض Google Wallet رسالة عامة. يمكنني سحب موافقتي بالتواصل مع الصيدلية.",
};

export function hasPharmacyConsent(customer: {
  pharmacyConsentVersion: string | null;
  pharmacyConsentAt: Date | null;
  pharmacyConsentWithdrawnAt: Date | null;
}) {
  return customer.pharmacyConsentVersion === PHARMACY_CONSENT_VERSION &&
    customer.pharmacyConsentAt !== null && customer.pharmacyConsentWithdrawnAt === null;
}

export function hasPharmacyWalletConsent(customer: Parameters<typeof hasPharmacyConsent>[0] & { pharmacyWalletConsentAt: Date | null }) {
  return hasPharmacyConsent(customer) && customer.pharmacyWalletConsentAt !== null;
}

export function isEligibleForDirectPharmacyConsent(birthday: Date, now = new Date()) {
  const year = now.getUTCFullYear() - 15;
  const month = now.getUTCMonth();
  const day = Math.min(now.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  const cutoff = new Date(Date.UTC(year, month, day, 23, 59, 59, 999));
  return birthday <= cutoff;
}
