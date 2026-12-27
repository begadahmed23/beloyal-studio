import { issueReward } from "@/lib/hybrid/reward-qr";
import { balance } from "@/lib/hybrid/engine";
import { signWatch, verifyWatch } from "@/lib/hybrid/live";
import { createHash } from "node:crypto";
import { getRewardName } from "@/lib/business/terminology";
import { googleWalletEnabled } from "@/lib/wallet/google";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { appleWalletEnabled } from "@/lib/wallet/config";
import { prisma } from "@/lib/prisma";
import {
  applyPublicRateLimit,
  publicApiRateLimiters,
} from "@/lib/public-api-security";

type RouteContext = {
  params: Promise<{ token: string }>;
};

const tokenSchema = z.string().trim().regex(/^[a-f0-9]{48}$/i);

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function currentYearInTimezone(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
  }).formatToParts(new Date());

  return Number(
    parts.find((part) => part.type === "year")?.value ??
      new Date().getUTCFullYear(),
  );
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  try {
    const { token } = await context.params;
    const watch = verifyWatch(token, request.headers.get("x-card-watch"));
    const rateLimitResponse = await applyPublicRateLimit(
      request,
      publicApiRateLimiters.card,
      watch ? "hybrid-watch:" + createHash("sha256").update(token).digest("hex") : "public-card",
    );

    if (rateLimitResponse) {
      return rateLimitResponse;
    }

    const tokenResult = tokenSchema.safeParse(token);

    if (!tokenResult.success) {
      return jsonResponse({ message: "Loyalty card not found." }, 404);
    }

    const customer = await prisma.customer.findFirst({
      where: {
        publicToken: tokenResult.data,
        cafe: { isActive: true },
      },
      select: {
        id: true,
        memberNumber: true,
        publicToken: true,
        pharmacyAppleReplacedAt: true,
        name: true,
        birthday: true,
        milestoneUsed: true, stamps: true,
        pointsBalance: true,
        feedbackRewardedAt: true,
        rewardEarnedAt: true,
        createdAt: true,
        updatedAt: true,
        cafe: {
          select: {
            id: true,
            name: true,
            slug: true,
            businessType: true,
          loyaltyMode: true,
          restaurantCategory: true,
            logoUrl: true,
            theme: true,
            primaryColor: true,
            secondaryColor: true,
            backgroundColor: true,
            milestoneAt: true, milestoneLabel: true, milestoneReward: true, rewardTarget: true,
            rewardName: true,
            rewardDescription: true,
            eligiblePurchaseDescription: true,
            minimumPurchaseAmount: true,
            feedbackEnabled: true,
            feedbackRewardEnabled: true,
            googleReviewUrl: true,
            timezone: true,
            birthdayRewardsEnabled: true,
            birthdayRewardName: true,
            birthdayRewardDescription: true,
            birthdayPurchaseRequirement: true,
            birthdayValidityDays: true,
            birthdayReminderDaysBefore: true,
            birthdayFriendDiscountEnabled: true,
            birthdayOneFriendDiscount: true,
            birthdayGroupDiscount: true,
          },
        },
      },
    });

    if (!customer || !customer.cafe) {
      return jsonResponse({ message: "Loyalty card not found." }, 404);
    }

    // Skip tenant event replay and payload transfer for unchanged cards.
    // Recompute expiry, redemption code and configuration at least every five seconds.
    if (watch && customer.cafe.loyaltyMode === "HYBRID" &&
        watch.revision === +customer.updatedAt && Date.now() - watch.issued < 5000) {
      return new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
    }
    const cafe = {
      ...customer.cafe,
      birthdayRewardsEnabled: customer.cafe.businessType !== "PHARMACY" && customer.cafe.birthdayRewardsEnabled,
      rewardName: getRewardName(customer.cafe),
      feedbackRewardEnabled: customer.cafe.loyaltyMode === "STAMPS" && customer.cafe.feedbackRewardEnabled,
      minimumPurchaseAmount: customer.cafe.minimumPurchaseAmount?.toString() ?? null,
      feedbackEnabled:
        customer.cafe.feedbackEnabled ??
        customer.cafe.businessType === "CAFE",
    };

    const selection = request.nextUrl.searchParams.get("reward");
    if (selection !== null) {
      if (cafe.loyaltyMode !== "HYBRID" || !/^\d{1,2}$/.test(selection))
        return jsonResponse({ message: "Invalid reward" }, 400);
      const { m, r } = await (await import("@/lib/hybrid/store")).readMember(cafe.id, customer.id);
      const index = Number(selection), reward = r.shop[index], now = Date.now();
      if (!reward?.enabled || reward.cost > balance(m, now) ||
          (reward.type === "first" && m.packs.length))
        return jsonResponse({ message: "Reward unavailable. Refresh your card." }, 409);
      return jsonResponse({ qr: issueReward(cafe.id, customer, r, index, now), reward, points: balance(m, now) });
    }

    const birthdayRewardYear = currentYearInTimezone(
      cafe.timezone?.trim() || "Africa/Cairo",
    );

    const birthdayRedemption = cafe.birthdayRewardsEnabled
      ? await prisma.birthdayRewardRedemption.findUnique({
          where: {
            customerId_year: {
              customerId: customer.id,
              year: birthdayRewardYear,
            },
          },
          select: {
            redeemedAt: true,
            year: true,
          },
        })
      : null;

    const rewards = cafe.loyaltyMode === "POINTS" ? await prisma.pointsReward.findMany({
      where: { cafeId: cafe.id, enabled: true, archivedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        locations: { some: { location: { archivedAt: null } } } },
      orderBy: [{ cost: "asc" }, { id: "asc" }],
      select: { id: true, name: true, description: true, conditions: true, photoUrl: true, cost: true,
        locations: { where: { location: { archivedAt: null } }, select: { location: { select: { name: true } } } } },
    }) : [];

    return jsonResponse({
      ...(cafe.loyaltyMode === "POINTS" && { pointsBalance: customer.pointsBalance, rewards: rewards.map(reward => {
        const remaining = reward.cost.minus(customer.pointsBalance);
        return { ...reward, remaining: remaining.gt(0) ? remaining.toFixed() : "0" };
      }) }),
      ...(cafe.loyaltyMode==="HYBRID"&&{hybrid:await (async()=>{
        const {m,r}=await (await import("@/lib/hybrid/store")).readMember(cafe.id,customer.id)
        return {r,standardReferralStamps:cafe.slug==="oja",watch:signWatch(token,+customer.updatedAt),now:Date.now(),code:(await import("@/lib/hybrid/confirmation")).challenge(customer.id,customer.updatedAt),m:{...m,ref:"",history:m.history.map(h=>({...h,actor:"",branch:"",reason:undefined}))}}
      })()}),
      appleWalletEnabled: appleWalletEnabled(),
      googleWalletEnabled: googleWalletEnabled(),
      id: customer.id,
      memberNumber: customer.memberNumber,
      publicToken: customer.publicToken,
      name: customer.name,
      birthday: customer.birthday,
      milestoneUsed: customer.milestoneUsed, stamps: customer.stamps,
      feedbackRewardedAt: customer.feedbackRewardedAt,
      rewardEarnedAt: customer.rewardEarnedAt,
      birthdayRewardRedeemedAt: birthdayRedemption?.redeemedAt ?? null,
      birthdayRewardYear: birthdayRedemption?.year ?? birthdayRewardYear,
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
      cafe,
    });
  } catch (error) {
    console.error("Public card error:", error);

    return jsonResponse(
      { message: "Failed to load loyalty card." },
      500,
    );
  }
}
