import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { put } from "@vercel/blob";
import sharp from "sharp";
import { z } from "zod";
import { pointsCustomerCount, pointsCustomerPage, pointsCustomerScope, pointsMemberSearch } from "@/lib/business/points-members";
import { prisma } from "@/lib/prisma";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { applyPublicRateLimit, publicApiRateLimiters } from "@/lib/public-api-security";
import { cashierRefundWindowMs, RecentPurchaseError, activeRewardWhere, pointsEntrySchema, recordPointsEntry } from "@/lib/business/points-ledger";
import { loyaltyTokenPattern } from "@/lib/business/loyalty-scan";
import { rewardClaimStatus } from "@/lib/business/reward-claim";
import { earningRateSchema, rewardCostSchema } from "@/lib/business/points";
import { StoreCapacityError, withStoreCapacity } from "@/lib/business/store-capacity";
import { walletPassTypesForBusiness, walletUpdatesEnabled } from "@/lib/wallet/config";
import { googleWalletHasUsers, googleWalletEnabled } from "@/lib/wallet/google";
import { passKey, walletRedis, scheduleBusinessWalletUpdate, scheduleWalletUpdate } from "@/lib/wallet/updates";

const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

const rewardInput = z.object({
  action: z.literal("reward"),
  restoreFrom: z.iso.datetime().nullish(),
  id: z.string().max(100).optional(),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(600),
  conditions: z.string().trim().max(1000),
  cost: rewardCostSchema,
  photoUrl: z.url().nullable(),
  enabled: z.boolean(),
  expiresAt: z.iso.datetime().nullable(),
  locationIds: z.array(z.string().max(100)).min(1).max(100),
});

const adminInput = z.discriminatedUnion("action", [
  rewardInput,
  z.object({ action: z.literal("rate"), rate: earningRateSchema }),
  z.object({ action: z.literal("delete"), id: z.string().min(1).max(100), archivedAt: z.iso.datetime().nullable() }).strict(),
  z.object({ action: z.literal("archive"), id: z.string().max(100) }),
]);

function rewardPhotoStoreId() {
  return process.env.BLOB_PUBLIC_STORE_ID?.trim() || process.env.BOLB_PUBLIC_STORE_ID?.trim();
}

async function accessPoints(request: NextRequest) {
  const access = await requireActiveCafe(request.headers);
  if (!access.allowed) return json({ message: access.message }, access.status);
  const { cafe, cafeId, user } = access.authData;
  if (!cafeId || cafe?.loyaltyMode !== "POINTS" || (user.role !== "CASHIER" && user.role !== "CAFE_ADMIN")) {
    return json({ message: "Points loyalty access required." }, 403);
  }
  return { cafe, cafeId, user, admin: user.role === "CAFE_ADMIN" };
}

export async function GET(request: NextRequest) {
  const access = await accessPoints(request);
  if (access instanceof NextResponse) return access;
  const { cafe, cafeId, user, admin } = access;
  const search = request.nextUrl.searchParams.get("search")?.trim().slice(0, 100) ?? "";
  const checkout = request.nextUrl.searchParams.get("checkout") === "1";
  const rewardsOnly = request.nextUrl.searchParams.get("view") === "rewards";
  const claimCode = checkout ? request.headers.get("x-reward-code") : null;
  if (claimCode && (cafe.slug === "rony-el-soury" || cafe.slug === "point")) return json({ message: "Scan the membership QR instead." }, 400);
  const claim = claimCode && loyaltyTokenPattern.test(claimCode)
    ? await prisma.pointsRewardClaim.findFirst({
        where: { code: claimCode, cafeId },
        select: { customerId: true, rewardId: true, cost: true, code: true, expiresAt: true, consumedAt: true },
      }) : null;
  if (claimCode && (!claim || rewardClaimStatus(claim) === "expired")) {
    return json({ message: "This reward code has expired. Ask the customer to open a fresh code." }, 410);
  }
  if (claim?.consumedAt) return json({ message: "This reward code has already been redeemed." }, 409);
  const customerId = claim?.customerId ?? request.nextUrl.searchParams.get("customer")?.slice(0, 100);
  const token = search.match(/^(?:BL:|https?:\/\/[^/]+\/card\/)?([a-f0-9]{48})\/?$/i)?.[1];
  const locations = await prisma.cafeLocation.findMany({
    where: { cafeId, archivedAt: null, ...(!admin && { id: user.cashierLocationId ?? "" }) },
    select: { id: true, name: true }, orderBy: { name: "asc" },
  });
  const matchedCustomers = {
    cafeId,
    ...(customerId ? { id: customerId } : token ? { publicToken: token } : pointsMemberSearch(search)),
  };
  if (request.nextUrl.searchParams.get("directory") === "1") {
    const branch = request.nextUrl.searchParams.get("branch");
    const where = { ...matchedCustomers, ...(branch && branch.length <= 100 && { joinLocationId: branch }) };
    const pageValue = Number(request.nextUrl.searchParams.get("page") ?? "1");
    const page = Number.isSafeInteger(pageValue) && pageValue > 0 ? Math.min(pageValue, 10000) : 1;
    const take = 24;
    if (admin && request.nextUrl.searchParams.get("spending") === "1") {
      const scope = pointsCustomerScope(cafeId, cafe.timezone, request.nextUrl.searchParams);
      const [members, total] = await Promise.all([
        pointsCustomerPage(cafeId, scope, { offset: (page - 1) * take, take }),
        pointsCustomerCount(scope),
      ]);
      return json({ members, total, page, pageSize: take, locations });
    }
    const [members, total] = await Promise.all([
      prisma.customer.findMany({
        where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * take, take,
        select: { id: true, name: true, memberNumber: true, pointsBalance: true, createdAt: true, updatedAt: true,
          ...(admin && { phone: true, birthday: true, joinLocation: { select: { name: true } } }) },
      }),
      prisma.customer.count({ where }),
    ]);
    return json({ members, total, page, pageSize: take, locations: admin ? locations : [] });
  }

  const [rewards, members, history, totals] = await Promise.all([
    admin && customerId && !checkout ? [] : prisma.pointsReward.findMany({
      where: {
        cafeId,
        ...(admin && !checkout ? (rewardsOnly ? { locations: { some: {} } } : { archivedAt: null }) : activeRewardWhere()),
        ...(!admin && { locations: { some: { locationId: user.cashierLocationId ?? "", location: { archivedAt: null } } } }),
      },
      orderBy: { cost: "asc" }, include: { locations: { select: { locationId: true } } },
    }),
    search || customerId ? prisma.customer.findMany({
      where: matchedCustomers,
      select: { id: true, memberNumber: true, name: true, pointsBalance: true,
        ...(admin && { birthday: true, joinLocation: { select: { name: true } } }),
        ...(admin && customerId && !checkout && { phone: true, instagram: true, stamps: true, createdAt: true, updatedAt: true, publicToken: true }) },
      orderBy: { name: "asc" }, take: 25,
    }) : [],
    admin && !checkout && !rewardsOnly ? prisma.pointsTransaction.findMany({
      where: { cafeId, ...(customerId && { customerId }) }, orderBy: { createdAt: "desc" }, take: 80,
      select: { id: true, kind: true, amount: true, delta: true, rewardName: true, receipt: true, serviceDetails:true,
        actorName: true, createdAt: true, balanceAfter: true, customerId: true,
        location: { select: { name: true } }, customer: { select: { name: true } } },
    }) : [],
    admin && !checkout && !rewardsOnly ? prisma.pointsTransaction.groupBy({
      by: ["kind"], where: { cafeId, ...(customerId && { customerId }) },
      _count: { _all: true }, _sum: { amount: true, delta: true },
    }) : [],
  ]);
  const analytics = admin && !checkout && !rewardsOnly && !search && !customerId ? await prisma.$queryRaw<{
    members: number; newMembers: number; returning: number; outstanding: string; today: string;
  }[]>`
    SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE ${cafe.timezone}, 'YYYY-MM-DD') AS today,
      count(*)::int AS members,
      count(*) FILTER (WHERE c."createdAt" >= CURRENT_TIMESTAMP - interval '30 days')::int AS "newMembers",
      count(*) FILTER (WHERE (SELECT count(*) FROM "PointsTransaction" t
        WHERE t."cafeId" = c."cafeId" AND t."customerId" = c.id AND t.kind = 'PURCHASE') > 1)::int AS returning,
      coalesce(sum(c."pointsBalance"), 0)::text AS outstanding
    FROM "Customer" c WHERE c."cafeId" = ${cafeId}
  ` : null;
  const [daily, branches, popular, wallet] = await Promise.all([
    analytics ? prisma.$queryRaw<{ name: string; amount: string }[]>`
      SELECT to_char((t."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${cafe.timezone}, 'YYYY-MM-DD') AS name,
        sum(CASE WHEN kind='REFUND' THEN -amount ELSE amount END)::text AS amount
      FROM "PointsTransaction" t WHERE t."cafeId"=${cafeId}
        AND t."createdAt" >= ((((CURRENT_TIMESTAMP AT TIME ZONE ${cafe.timezone})::date - 29)::timestamp
          AT TIME ZONE ${cafe.timezone}) AT TIME ZONE 'UTC') AND amount IS NOT NULL
      GROUP BY 1 ORDER BY 1
    ` : [],
    analytics ? prisma.$queryRaw<{ id: string; name: string; count: number; amount: string }[]>`
      SELECT l.id, l.name, count(*) FILTER (WHERE t.kind='PURCHASE')::int AS count,
        coalesce(sum(CASE WHEN t.kind='REFUND' THEN -t.amount ELSE t.amount END), 0)::text AS amount
      FROM "CafeLocation" l LEFT JOIN "PointsTransaction" t ON t."cafeId"=l."cafeId" AND t."locationId"=l.id
      WHERE l."cafeId"=${cafeId} GROUP BY l.id ORDER BY count DESC, l.name
    ` : [],
    analytics ? prisma.$queryRaw<{ name: string; count: number }[]>`
      SELECT "rewardName" AS name, count(*)::int AS count FROM "PointsTransaction"
      WHERE "cafeId"=${cafeId} AND kind='REDEMPTION' GROUP BY "rewardName" ORDER BY count DESC, name LIMIT 10
    ` : [],
    admin && !checkout && customerId && members.length ? getWalletStatus(customerId, cafe.slug) : undefined,
  ]);
  const now = new Date();
  const refundable = checkout && !claimCode && !admin && locations.length === 1
    && members.length === 1 && (customerId || token)
    ? await prisma.pointsTransaction.findMany({
      where: { cafeId, locationId: locations[0].id, customerId: members[0].id, kind: "PURCHASE",
        createdAt: { gt: new Date(now.getTime() - cashierRefundWindowMs), lte: now } },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, amount: true,
        refunds: { where: { kind: "REFUND" }, select: { amount: true } } },
    }) : undefined;
  const refundOptions = refundable?.flatMap(row => {
    const remaining = row.refunds.reduce((sum, refund) => sum.minus(refund.amount ?? 0), new Prisma.Decimal(row.amount ?? 0));
    return remaining.gt(0) ? [{ id: row.id, createdAt: row.createdAt, amount: row.amount, remaining: remaining.toFixed(2) }] : [];
  });
  const carMember = cafe.slug === "point" && locations.length && members.length === 1 && (token || customerId) ? members[0] : null;
  const vehicle = carMember ? await prisma.vehicleRecord.findFirst({
    where:{cafeId,customerId:carMember.id},orderBy:{createdAt:"desc"},select:{model:true,plate:true}
  }) : undefined;
  const visits = carMember && checkout ? await prisma.pointsTransaction.findMany({
    where:{cafeId,customerId:carMember.id,locationId:{in:locations.map(l=>l.id)}},
    orderBy:{createdAt:"desc"},take:80,
    select:{id:true,createdAt:true,amount:true,receipt:true,serviceDetails:true,kind:true,rewardName:true,delta:true,actorName:true}
  }) : undefined;
  const withService = <T extends {serviceDetails:string|null;receipt:string|null}>(row:T) =>
    ({...row,receipt:row.serviceDetails ?? row.receipt});
  return json({ vehicle, visits:visits?.map(withService), rate: cafe.pointsPerHundred, locations, rewards, refundOptions,
    claim: claim ? { rewardId: claim.rewardId, cost: claim.cost, expiresAt: claim.expiresAt, now: new Date() } : undefined,
    members: wallet ? members.map(member => ({ ...member, wallet })) : members,
    history:history.map(withService), totals, analytics: analytics?.[0], ...(analytics && { breakdown: { daily, branches, popular } }) });
}

async function getWalletStatus(customerId: string, slug: string) {
  const [apple, google] = await Promise.allSettled([
    walletUpdatesEnabled() ? Promise.all(walletPassTypesForBusiness(slug).map(type =>
      walletRedis().hlen(passKey(customerId, type)))).then(counts => counts.some(count => count > 0)) : false,
    googleWalletEnabled() ? googleWalletHasUsers(customerId) : false,
  ]);
  return { apple: apple.status === "fulfilled" ? apple.value : null,
    google: google.status === "fulfilled" ? google.value : null };
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) return json({ message: "Invalid request origin." }, 403);
  const access = await accessPoints(request);
  if (access instanceof NextResponse) return access;
  const { cafeId, user, admin } = access;
  const limited = await applyPublicRateLimit(request, publicApiRateLimiters.card, `points:${user.id}`);
  if (limited) return limited;

  try {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      if (!admin) return json({ message: "Administrator access required." }, 403);
      const image = (await request.formData()).get("photo");
      if (!(image instanceof File) || !["image/png", "image/jpeg", "image/webp"].includes(image.type) || image.size > 4000000) {
        return json({ message: "Choose a PNG, JPEG or WebP photo below 4 MB." }, 400);
      }
      let bytes: Buffer;
      try {
        bytes = await sharp(Buffer.from(await image.arrayBuffer()), { limitInputPixels: 16000000 })
          .rotate().resize(1200, 1200, { fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
      } catch {
        return json({ message: "The photo could not be read." }, 400);
      }
      const blob = await put(`cafes/${cafeId}/rewards/photo.webp`, bytes, {
        access: "public", addRandomSuffix: true, contentType: "image/webp", storeId: rewardPhotoStoreId(),
      });
      return json({ photoUrl: blob.url });
    }
    const body: unknown = await request.json().catch(() => null);
    if (access.cafe.slug === "point") {
      const edit = z.object({action:z.literal("vehicle"), customerId:z.string().min(1).max(100),
        model:z.string().trim().max(80), plate:z.string().trim().max(32)}).safeParse(body);
      if (edit.success) {
        const {customerId,model,plate} = edit.data;
        await withStoreCapacity(cafeId,async tx=>{
          const location = await tx.cafeLocation.findFirst({where:{cafeId,archivedAt:null,...(!admin && {id:user.cashierLocationId ?? ""})}});
          if(!location || !await tx.customer.findFirst({where:{id:customerId,cafeId},select:{id:true}}))
            throw new StoreCapacityError("Member unavailable.",404);
          await tx.vehicleRecord.create({data:{cafeId,customerId,model,plate,actorId:user.id}});
        });
        return json({model,plate});
      }
    }
    const transaction = pointsEntrySchema.safeParse(body);
    if (transaction.success) {
      const result = await recordPointsEntry(cafeId, { id: user.id, role: admin ? "CAFE_ADMIN" : "CASHIER" }, transaction.data);
      if (!result.replay) scheduleWalletUpdate(transaction.data.customerId, transaction.data.kind === "REDEMPTION" ? "redemption" : "balance");
      if (result.creditedReferrer) scheduleWalletUpdate(result.creditedReferrer, "balance");
      return json({ referralAwarded: !!result.creditedReferrer, balance: result.balance, delta: result.entry.delta, id: result.entry.id, replay: result.replay });
    }
    if (!admin) return json({ message: "Enter valid transaction details." }, 400);
    const parsed = adminInput.safeParse(body);
    if (!parsed.success) return json({ message: "Enter valid points or reward settings." }, 400);
    const action = parsed.data;
    await withStoreCapacity(cafeId, async tx => {
      // Saved passes use the business revision to discover catalog changes.
      if ((access.cafe.slug === "rony-el-soury" || access.cafe.slug === "point") && action.action !== "rate") {
        await tx.cafe.update({where:{id:cafeId},data:{updatedAt:new Date()}});
      }
      if (action.action === "rate") {
        await tx.cafe.update({ where: { id: cafeId }, data: { pointsPerHundred: action.rate } });
        return;
      }
      if (action.action === "delete") {
        // A listed reward always has a branch. Detach it permanently, retaining
        // the underlying row only when transaction history references it.
        const key = { cafeId, rewardId: action.id };
        const removed = await tx.pointsReward.updateMany({
          where: { cafeId, id: action.id, locations: { some: {} },
            archivedAt: action.archivedAt ? new Date(action.archivedAt) : null },
          data: { enabled: false, archivedAt: new Date() },
        });
        if (!removed.count) throw new StoreCapacityError("Reward changed or no longer exists. Refresh rewards.", 409);
        await tx.pointsRewardClaim.deleteMany({ where: key });
        await tx.pointsRewardLocation.deleteMany({ where: key });
        await tx.pointsReward.deleteMany({ where: { cafeId, id: action.id, transactions: { none: {} } } });
        return;
      }
      if (action.action === "archive") {
        const result = await tx.pointsReward.updateMany({
          where: { cafeId, id: action.id, archivedAt: null }, data: { enabled: false, archivedAt: new Date() },
        });
        if (!result.count) throw new StoreCapacityError("Reward not found.", 404);
        return;
      }
      const locationIds = [...new Set(action.locationIds)];
      const count = await tx.cafeLocation.count({ where: { cafeId, archivedAt: null, id: { in: locationIds } } });
      if (count !== locationIds.length) throw new StoreCapacityError("Choose active branches for the reward.", 400);
      if (action.photoUrl) {
        const url = new URL(action.photoUrl);
        const store = rewardPhotoStoreId()?.toLowerCase().replace(/^store_/, "");
        if (!store || url.protocol !== "https:" || url.host !== `${store}.public.blob.vercel-storage.com` ||
            !url.pathname.startsWith(`/cafes/${cafeId}/rewards/`)) throw new StoreCapacityError("Choose an uploaded reward photo.", 400);
      }
      const data = {
        name: action.name, description: action.description || null, conditions: action.conditions || null,
        cost: action.cost, photoUrl: action.photoUrl, enabled: action.enabled,
        expiresAt: action.expiresAt ? new Date(action.expiresAt) : null,
      };
      if (action.id) {
        const changed = await tx.pointsReward.updateMany({
          where: { cafeId, id: action.id, locations: { some: {} }, archivedAt: action.restoreFrom ? new Date(action.restoreFrom) : null },
          data: { ...data, archivedAt: null },
        });
        if (!changed.count) throw new StoreCapacityError("Reward not found.", 404);
        await tx.pointsRewardLocation.deleteMany({ where: { cafeId, rewardId: action.id } });
      }
      const rewardId = action.id ?? (await tx.pointsReward.create({ data: { ...data, cafeId } })).id;
      await tx.pointsRewardLocation.createMany({ data: locationIds.map(locationId => ({ cafeId, rewardId, locationId })) });
    });
    if (action.action === "rate" || (access.cafe.slug === "rony-el-soury" || access.cafe.slug === "point")) scheduleBusinessWalletUpdate(cafeId);
    return json({ ok: true });
  } catch (error) {
    if (error instanceof RecentPurchaseError) {
      return json({ message: error.message, recentPurchaseId: error.purchaseId, points: error.points, previousAmount:error.previousAmount }, 409);
    }
    if (error instanceof StoreCapacityError) return json({ message: error.message }, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return json({ message: "This transaction has already been recorded." }, 409);
    }
    console.error("Points request failed", error instanceof Error ? error.name : "Unknown error");
    return json({ message: "The points request failed. Try again." }, 500);
  }
}
