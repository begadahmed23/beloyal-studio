import { createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";

export const referralBonus = 200;

// Called only inside the transaction creating a new membership. Existing cards
// and recovery requests must never acquire or replace an invitation.
export async function registerInvitation(
  tx: Prisma.TransactionClient, cafeId: string, friendId: string, phone: string, target: string,
) {
  const referrer = await tx.customer.findFirst({
    where: { cafeId, ...(target.startsWith("BL-") ? { memberNumber: target } : { phone: target }) },
    select: { id: true, phone: true },
  });
  if (!referrer || referrer.id === friendId || referrer.phone === phone) throw new Error("Invalid referral code");
  await tx.pointsReferral.create({ data: { cafeId, friendId, referrerId: referrer.id } });
}

// Runs under the same business lock and transaction as the qualifying sale.
// Refunds reverse purchase points only. The bonus remains in the ledger.
export async function creditInvitation(tx: Prisma.TransactionClient,
  sale: { id: string; cafeId: string; locationId: string; actorId: string; actorName: string; requestHash: string },
  friendId: string, phone: string | null, referrerId: string,
) {
  if (!phone || friendId === referrerId) return;
  const { cafeId, locationId, actorId, actorName, requestHash } = sale;
  const previousSale = await tx.pointsTransaction.findFirst({
    where: { cafeId, customerId: friendId, kind: "PURCHASE", id: { not: sale.id } }, select: { id: true },
  });
  if (previousSale) return;
  // The unique request ID also covers a deleted membership rejoining by phone.
  // Do not retain a phone number or public card token in the bonus entry.
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Referral key unavailable");
  const key = createHmac("sha256", secret).update(JSON.stringify(["salon-referral", cafeId, phone])).digest("hex");
  const requestId = "referral:" + key;
  const credited = await tx.pointsTransaction.findUnique({
    where: { cafeId_requestId: { cafeId, requestId } }, select: { id: true },
  });
  if (credited) return;
  const referrer = await tx.customer.update({
    where: { cafeId_id: { cafeId, id: referrerId } },
    data: { pointsBalance: { increment: referralBonus } }, select: { pointsBalance: true },
  });
  await tx.pointsTransaction.create({
    data: { cafeId, customerId: referrerId, kind: "REFERRAL", purchaseId: sale.id,
      delta: referralBonus, balanceAfter: referrer.pointsBalance, locationId, actorId, actorName, requestId, requestHash },
  });
  return referrerId;
}
