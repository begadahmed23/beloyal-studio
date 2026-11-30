export const PHARMACY_CONSENT_VERSION = "pharmacy-medications-wallet-v1";

export const PHARMACY_PROCESSING_CONSENT_TEXT = {
  en: "I agree that authorized pharmacy staff may record my monthly medication names and track which items are unavailable. I can withdraw this consent by contacting the pharmacy.",
  ar: "أوافق على أن يسجّل موظفو الصيدلية المخوّلون أسماء أدويتي الشهرية ويتابعوا الأدوية غير المتوفرة. يمكنني سحب موافقتي بالتواصل مع الصيدلية.",
};

export const PHARMACY_WALLET_CONSENT_TEXT = {
  en: "I agree to receive Wallet updates when medication is unavailable. My monthly medications appear on the front of my verified Apple Wallet card, and missing items appear in its details. Medication names may appear on the lock screen and anyone with access to my device may see them. Google Wallet updates use a generic message. I can withdraw this consent by contacting the pharmacy.",
  ar: "أوافق على تلقي تحديثات عبر المحفظة عند عدم توفر دواء. تظهر أدويتي الشهرية على واجهة بطاقة Apple Wallet الموثّقة، وتظهر الأدوية غير المتوفرة في تفاصيلها. قد تظهر أسماء الأدوية على شاشة القفل ويراها أي شخص يمكنه الوصول إلى جهازي. يعرض Google Wallet رسالة عامة. يمكنني سحب موافقتي بالتواصل مع الصيدلية.",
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

// The shared legacy Customer schema requires a date. This fixed internal marker is
// NOT a date of birth, and must never be used to establish age or run birthday campaigns.
export const noPharmacyBirthday = () => new Date("1900-01-01T00:00:00.000Z");
export const isNoPharmacyBirthday = (date: Date) => date.getTime() === noPharmacyBirthday().getTime();
