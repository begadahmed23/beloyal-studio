export function pharmacyProcessingEnabled(slug: string) {
  return Boolean(process.env.PHARMACY_PRIVACY_RELEASE?.trim()) &&
    (process.env.PHARMACY_APPROVED_SLUGS ?? "").split(",").some(value => value.trim() === slug) &&
    /^[a-f0-9]{64}$/i.test(process.env.PHARMACY_ENCRYPTION_KEY ?? "");
}

export function pharmacyNamedAppleEnabled(slug: string) {
  return pharmacyProcessingEnabled(slug) && process.env.PHARMACY_NAMED_APPLE_NOTICES === "true";
}
