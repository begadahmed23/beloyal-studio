// Match requireAuth: a staff assignment takes precedence over a legacy cashier link.
export function assignedReceptionist(id: string, cafeId: string, branch: string | null) {
  if (!branch) throw new Error("Assigned branch required");
  return {
    id,
    role: "CASHIER" as const,
    isEnabled: true,
    OR: [{ staffCafeId: cafeId }, { staffCafeId: null, cashierCafeId: cafeId }],
    cashierLocationId: branch,
    cashierLocation: { cafeId, archivedAt: null },
  };
}
