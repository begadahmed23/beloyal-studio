export function pharmacyProcessingSlugs() {
  if (!process.env.PHARMACY_PRIVACY_RELEASE?.trim() ||
    !/^[a-f0-9]{64}$/i.test(process.env.PHARMACY_ENCRYPTION_KEY ?? "")) return [];
  return (process.env.PHARMACY_APPROVED_SLUGS ?? "").split(",").map(slug => slug.trim()).filter(Boolean);
}

export function pharmacyProcessingEnabled(slug: string) {
  const allowed = pharmacyProcessingSlugs();
  return allowed.includes("*") || allowed.includes(slug);
}

export function pharmacyNamedAppleEnabled(slug: string) {
  return pharmacyProcessingEnabled(slug) && process.env.PHARMACY_NAMED_APPLE_NOTICES === "true";
}
