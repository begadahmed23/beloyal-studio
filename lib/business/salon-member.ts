import { businessCashiers, StoreCapacityError, withStoreCapacity } from "./store-capacity";

export const deletionSlugs = ["rony-el-soury", "point"];

type Actor = { id: string; role: "CAFE_ADMIN" | "CASHIER" };
type Confirmation = { memberNumber: string; updatedAt: string };

export function deleteSalonMember(cafeId: string, actor: Actor, id: string, confirmation: Confirmation) {
  // Use the checkout lock so a concurrent credit cannot be discarded silently.
  return withStoreCapacity(cafeId, async tx => {
    const cashier = actor.role === "CASHIER";
    const cafe = await tx.cafe.findFirst({
      where: { id: cafeId, slug: { in: deletionSlugs }, loyaltyMode: "POINTS", isActive: true },
      select: { slug: true, locations: { where: { archivedAt: null }, select: { id: true } } },
    });
    const user = await tx.user.findFirst({
      where: {
        id: actor.id, isEnabled: true,
        ...(cashier ? businessCashiers(cafeId) : {
          role: "CAFE_ADMIN", OR: [{ staffCafeId: cafeId }, { staffCafeId: null, cafeId }],
        }),
      },
      select: { cashierLocationId: true },
    });
    if (!cafe || !user || (cashier && !cafe.locations.some(l => l.id === user.cashierLocationId))) {
      throw new StoreCapacityError("Deletion not allowed.", 403);
    }
    const customer = await tx.customer.findFirst({
      where: { id, cafeId },
      select: { memberNumber: true, updatedAt: true, joinLocationId: true },
    });
    if (!customer) throw new StoreCapacityError("Member not found.", 404);
    // Older registrations may have no signup location in a single-branch salon.
    const branch = customer.joinLocationId ?? (cafe.locations.length === 1 ? cafe.locations[0].id : null);
    if (cashier && branch !== user.cashierLocationId) throw new StoreCapacityError("Wrong branch.", 403);
    if (customer.memberNumber !== confirmation.memberNumber || customer.updatedAt.toISOString() !== confirmation.updatedAt) {
      throw new StoreCapacityError("Member changed. Refresh before deleting.", 409);
    }
    await tx.pointsTransaction.updateMany({ where: { cafeId, customerId: id }, data: {
      customerId: null,
      // POINT service descriptions and legacy receipts can contain the license plate.
      ...(cafe.slug === "point" && { serviceDetails: null, receipt: null }),
    } });
    const removed = await tx.customer.deleteMany({ where: { id, cafeId, updatedAt: customer.updatedAt } });
    if (!removed.count) throw new StoreCapacityError("Member changed. Refresh before deleting.", 409);
  });
}
