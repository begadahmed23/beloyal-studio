// Display only. Checkout, QR creation and the ledger must use activeRewardWhere.
export function displayedRewards(now = new Date()) {
  return {
    locations: { some: { location: { archivedAt: null } } },
    OR: [
      { archivedAt: { not: null } },
      { enabled: true, archivedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    ],
  };
}

export const rewardDisplayOrder = [
  { archivedAt: { sort: "desc" as const, nulls: "first" as const } },
  { cost: "asc" as const },
  { id: "asc" as const },
];
