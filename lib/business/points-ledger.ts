import { creditInvitation } from "./salon-referrals";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { loyaltyTokenPattern } from "./loyalty-scan";
import { rewardClaimStatus } from "./reward-claim";
import { earnedPoints, purchaseAmountSchema } from "./points";
import { businessCashiers, StoreCapacityError, withStoreCapacity } from "./store-capacity";

export const cashierRefundWindowMs = 24 * 60 * 60 * 1000;
const id = z.string().min(1).max(100);
const requestFields = {
  customerId: id,
  locationId: id,
  requestId: z.uuid(),
};
export const pointsEntrySchema = z.discriminatedUnion("kind", [
  z.object({ ...requestFields, kind: z.literal("PURCHASE"), amount: purchaseAmountSchema,
    service: z.string().trim().min(1).max(180).optional(), confirmPurchaseId: id.optional() }),
  z.object({ ...requestFields, kind: z.literal("REDEMPTION"), rewardId: id, claimCode: z.string().regex(loyaltyTokenPattern).optional(),
    expectedCost: z.string().regex(/^\d{1,12}(?:\.\d{1,6})?$/).optional(),
    expectedBalance: z.string().regex(/^\d{1,12}(?:\.\d{1,6})?$/).optional() }),
  z.object({ ...requestFields, kind: z.literal("REFUND"), purchaseId: id, amount: purchaseAmountSchema,
    reason: z.string().trim().max(240).optional() }),
]).refine(entry => entry.kind !== "REDEMPTION" || Boolean(entry.claimCode || (entry.expectedBalance && entry.expectedCost)), "Missing redemption details");
type Entry = z.infer<typeof pointsEntrySchema>;
type Actor = { id: string; role: "CAFE_ADMIN" | "CASHIER" };

export class RecentPurchaseError extends StoreCapacityError {
  constructor(readonly purchaseId: string, readonly points: string, readonly previousAmount?: string) {
    super("A matching purchase was recorded in the last two minutes. Is this a new order?", 409);
  }
}

export function activeRewardWhere(now = new Date()): Prisma.PointsRewardWhereInput {
  return { enabled: true, archivedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

export function recordPointsEntry(cafeId: string, actor: Actor, entry: Entry) {
  return withStoreCapacity(cafeId, async tx => {
    const [cafe, user, location, customer] = await Promise.all([
      tx.cafe.findUniqueOrThrow({ where: { id: cafeId }, select: { slug: true, isActive: true, loyaltyMode: true, pointsPerHundred: true } }),
      tx.user.findFirst({ where: {
        id: actor.id, isEnabled: true,
        ...(actor.role === "CASHIER" ? businessCashiers(cafeId) : { role: "CAFE_ADMIN", OR: [{ staffCafeId: cafeId }, { staffCafeId: null, cafeId }] }),
      }, select: { name: true, cashierLocationId: true } }),
      tx.cafeLocation.findFirst({ where: { id: entry.locationId, cafeId, archivedAt: null }, select: { id: true } }),
      tx.customer.findUnique({ where: { cafeId_id: { cafeId, id: entry.customerId } }, select: { pointsBalance: true, phone: true, invitation: { select: { referrerId: true } } } }),
    ]);
    if (!cafe.isActive || cafe.loyaltyMode !== "POINTS") throw new StoreCapacityError("Points loyalty is unavailable.");
    if (!user || (actor.role === "CASHIER" && (user.cashierLocationId !== entry.locationId))) {
      throw new StoreCapacityError("You cannot process this transaction.", 403);
    }
    if (!customer) throw new StoreCapacityError("Member not found.", 404);

    const requestHash = createHash("sha256").update(JSON.stringify([actor.id, entry])).digest("hex");
    const previous = await tx.pointsTransaction.findUnique({ where: { cafeId_requestId: { cafeId, requestId: entry.requestId } } });
    if (previous) {
      if (previous.requestHash !== requestHash) throw new StoreCapacityError("That request has already been used.");
      return { entry: previous, balance: customer.pointsBalance, replay: true };
    }
    if (!location) throw new StoreCapacityError("Choose an active branch.", 400);

    const details: Pick<Prisma.PointsTransactionUncheckedCreateInput, "serviceDetails" | "amount" | "pointsPerHundred" | "rewardId" | "rewardName" | "rewardSnapshot" | "purchaseId" | "reason"> = {};
    let delta: Prisma.Decimal;

    if (entry.kind === "PURCHASE") {
      if (cafe.slug === "point") {
        if (!entry.service) throw new StoreCapacityError("Enter the service performed.", 400);
        const car = await tx.vehicleRecord.findFirst({where:{cafeId,customerId:entry.customerId},orderBy:{createdAt:"desc"}});
        details.serviceDetails = [entry.service, car?.model, car?.plate].filter(Boolean).join(" · ");
      }
      // The business lock serializes checkouts. Only acknowledge the exact purchase shown.
      const recent = await tx.pointsTransaction.findFirst({
        where: { cafeId, customerId: entry.customerId, locationId: entry.locationId,
          kind: "PURCHASE",
          ...(details.serviceDetails ? {
            OR: [
              { amount: entry.amount, createdAt: { gt: new Date(Date.now() - 120_000) } },
              // Earlier POINT visits used receipt for the service and car snapshot.
              { createdAt: { gt: new Date(Date.now() - 86_400_000) },
                OR: [{serviceDetails:details.serviceDetails}, {receipt:details.serviceDetails}] },
            ],
          } : {amount: entry.amount, createdAt:{gt:new Date(Date.now()-120_000)}}) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, delta: true, amount:true },
      });
      if (recent && recent.id !== entry.confirmPurchaseId) {
        throw new RecentPurchaseError(recent.id, recent.delta.toFixed(), recent.amount?.toString());
      }
      details.amount = entry.amount;
      details.pointsPerHundred = cafe.pointsPerHundred;
      delta = new Prisma.Decimal(earnedPoints(entry.amount, cafe.pointsPerHundred.toFixed()));
    } else if (entry.kind === "REDEMPTION") {
      const now = new Date();
      const key = { cafeId, customerId: entry.customerId, rewardId: entry.rewardId };
      const staffOnly = cafe.slug === "rony-el-soury" || cafe.slug === "point";
      if (staffOnly && (entry.claimCode || !entry.expectedCost || !entry.expectedBalance || !customer.pointsBalance.eq(entry.expectedBalance))) {
        throw new StoreCapacityError("Reopen the membership card and check the current balance.");
      }
      const claim = staffOnly ? null : await tx.pointsRewardClaim.findUnique({ where: { cafeId_customerId_rewardId: key } });
      if (!staffOnly && (!claim || claim.code !== entry.claimCode || rewardClaimStatus(claim, now) === "expired")) {
        throw new StoreCapacityError("This reward code has expired. Ask the customer to open a fresh code.", 410);
      }
      if (claim?.consumedAt) {
        throw new StoreCapacityError("This reward code has already been redeemed.");
      }

      const reward = await tx.pointsReward.findFirst({
        where: { cafeId, id: entry.rewardId, ...activeRewardWhere(now),
          locations: { some: { locationId: entry.locationId, location: { archivedAt: null } } } },
        select: { name: true, cost: true, description: true, conditions: true, photoUrl: true, expiresAt: true },
      });
      if (!reward) throw new StoreCapacityError("This reward is unavailable at this branch.");
      if (staffOnly && !reward.cost.eq(entry.expectedCost!)) throw new StoreCapacityError("Reward price changed. Reopen checkout.");
      if (claim) {
        if (!claim.cost.eq(reward.cost)) throw new StoreCapacityError("The reward changed. Ask the customer to open a fresh code.");
        const consumedAt = new Date();
        const consumed = await tx.pointsRewardClaim.updateMany({
          where: { ...key, code: entry.claimCode, consumedAt: null, expiresAt: { gt: consumedAt } },
          data: { consumedAt },
        });
        if (consumed.count !== 1) throw new StoreCapacityError("Ask the customer for a fresh reward code.", 410);
      }
      details.rewardId = entry.rewardId;
      details.rewardName = reward.name;
      details.rewardSnapshot = { ...reward, cost: reward.cost.toFixed(), expiresAt: reward.expiresAt?.toISOString() ?? null };
      delta = reward.cost.negated();
    } else {
      const purchase = await tx.pointsTransaction.findFirst({
        where: { cafeId, id: entry.purchaseId, customerId: entry.customerId, kind: "PURCHASE" },
        select: { amount: true, delta: true, pointsPerHundred: true, locationId: true, createdAt: true },
      });
      if (!purchase?.amount || !purchase.pointsPerHundred) throw new StoreCapacityError("Purchase not found.", 404);
      if (actor.role === "CASHIER") {
        const age = Date.now() - purchase.createdAt.getTime();
        if (purchase.locationId !== user.cashierLocationId || age < 0 || age >= cashierRefundWindowMs) {
          throw new StoreCapacityError("Cashier refunds require a purchase at your branch within the last 24 hours.", 403);
        }
      }
      const { _sum } = await tx.pointsTransaction.aggregate({
        where: { cafeId, purchaseId: entry.purchaseId, kind: "REFUND" },
        _sum: { amount: true, delta: true },
      });
      const refunded = new Prisma.Decimal(_sum.amount ?? 0).plus(entry.amount);
      if (refunded.gt(purchase.amount)) throw new StoreCapacityError("Refund exceeds the remaining purchase amount.");
      const cumulative = refunded.equals(purchase.amount) ? purchase.delta
        : new Prisma.Decimal(earnedPoints(refunded.toFixed(2), purchase.pointsPerHundred.toFixed()));
      delta = cumulative.plus(_sum.delta ?? 0).negated();
      details.amount = entry.amount;
      details.purchaseId = entry.purchaseId;
      // Refund notes are optional at checkout, but the ledger requires a non-null reason.
      details.reason = entry.reason || "No reason provided";
    }

    const balance = customer.pointsBalance.plus(delta);
    if (balance.isNegative() && !balance.isZero()) throw new StoreCapacityError("The member has insufficient points.");
    if (balance.gte("1000000000000")) throw new StoreCapacityError("The balance exceeds the supported limit.");
    await tx.customer.update({
      where: { cafeId_id: { cafeId, id: entry.customerId } },
      data: { pointsBalance: balance },
    });
    const result = await tx.pointsTransaction.create({
      data: { ...details, cafeId, customerId: entry.customerId, locationId: location.id, actorId: actor.id,
        actorName: user.name, kind: entry.kind, delta, balanceAfter: balance, requestId: entry.requestId, requestHash },
    });
    const creditedReferrer = cafe.slug === "rony-el-soury" && entry.kind === "PURCHASE" && customer.invitation
      ? await creditInvitation(tx, result, entry.customerId, customer.phone, customer.invitation.referrerId)
      : undefined;
    return { entry: result, balance, replay: false, creditedReferrer };
  });
}
