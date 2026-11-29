export function isSpendingTrackingEnabled(business: { spendingTrackingEnabled: boolean; businessType?: string }): boolean {
  return business.businessType !== "PHARMACY" && business.spendingTrackingEnabled;
}
