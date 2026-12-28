import { validMilestone } from "@/lib/business/milestone";
import { matchesOjaPreset } from "@/lib/hybrid/preset";
import { oja, starter } from "@/lib/hybrid/rules";
import { z } from "zod";
import { PHARMACY_COLORS } from "@/lib/pharmacy/branding";
import { dashboardPaletteSelect, dashboardPaletteUpdate, getDashboardPalette } from "@/lib/business/dashboard-palette";
import { NextRequest, NextResponse } from "next/server";
import { BusinessType, Prisma, RestaurantCategory } from "@prisma/client";

import { randomUUID } from "node:crypto";
import { newCredentialAccount } from "@/lib/auth/credentials";
import { isStrongPassword, passwordRequirements } from "@/lib/auth/password-policy";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/require-super-admin";
import {
  FIREY_NASH_COLORS,
  getBusinessThemeColors,
  APPLE_GREEN_DASHBOARD_THEME,
  PHARMACY_PURPLE_DASHBOARD_THEME,
  dashboardThemeOptions,
  DEFAULT_DASHBOARD_THEME,
  getDashboardThemeColors,
  getDefaultBusinessTheme,
  isRestaurantPalette,
} from "@/lib/cafe-theme";

import { branchQuote, earningRateSchema, fireyNashBrand, isFireyNashName, restaurantCategories } from "@/lib/business/points";
import { getBusinessTerminology } from "@/lib/business/terminology";

const TRIAL_DAYS = 14;

function createSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function differenceInDays(
  firstDate: Date,
  secondDate: Date,
) {
  return Math.ceil(
    (firstDate.getTime() - secondDate.getTime()) /
      (1000 * 60 * 60 * 24),
  );
}

export async function GET(request: NextRequest) {
  const admin = await requireSuperAdmin(request.headers);

  if (!admin) {
    return NextResponse.json(
      { message: "Forbidden." },
      { status: 403 },
    );
  }

  try {
    const now = new Date();

    const monthStartedAt = new Date(now);
    monthStartedAt.setUTCDate(1);
    monthStartedAt.setUTCHours(0, 0, 0, 0);

    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(
      thirtyDaysAgo.getDate() - 30,
    );

    const [
      cafes,
      newCustomerGroups,
      loyaltyEventsThisMonth,
      rewardsRedeemedThisMonth,
      activeCustomerGroups,
      activeBusinessGroups,
      recentActivityRows,
      paymentsThisMonth,
    ] = await Promise.all([
      prisma.cafe.findMany({
        orderBy: { createdAt: "desc" },

        select: {
          id: true,
          name: true,
          slug: true,
          businessType: true,
          logoUrl: true,
          theme: true,
          primaryColor: true,
          secondaryColor: true,
          backgroundColor: true,
          ...dashboardPaletteSelect,
          rewardTarget: true,
          rewardName: true,

          subscriptionStatus: true,
          trialStartedAt: true,
          trialEndsAt: true,
          subscriptionStartedAt: true,
          subscriptionEndsAt: true,
          lastPaymentAt: true,
          monthlyPrice: true,

          isActive: true,

          createdAt: true,
          updatedAt: true,

          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },

          _count: {
            select: {
              customers: true,
              transactions: true,
            },
          },
        },
      }),

      prisma.customer.groupBy({
        by: ["cafeId"],

        where: {
          createdAt: {
            gte: monthStartedAt,
            lt: now,
          },
        },

        _count: {
          _all: true,
        },
      }),

      prisma.stampTransaction.count({
        where: {
          createdAt: {
            gte: monthStartedAt,
            lt: now,
          },
        },
      }),

      prisma.stampTransaction.count({
        where: {
          type: "REDEEM",

          createdAt: {
            gte: monthStartedAt,
            lt: now,
          },
        },
      }),

      prisma.stampTransaction.groupBy({
        by: ["customerId"],

        where: {
          createdAt: {
            gte: monthStartedAt,
            lt: now,
          },
        },
      }),

      prisma.stampTransaction.findMany({
        where: {
          createdAt: {
            gte: monthStartedAt,
            lt: now,
          },
        },

        select: {
          customer: {
            select: {
              cafeId: true,
            },
          },
        },

        distinct: ["customerId"],
      }),

      prisma.stampTransaction.findMany({
        where: {
          createdAt: {
            gte: thirtyDaysAgo,
            lt: now,
          },
        },

        orderBy: {
          createdAt: "desc",
        },

        select: {
          createdAt: true,

          customer: {
            select: {
              cafeId: true,
            },
          },
        },
      }),

      prisma.payment.aggregate({
        where: {
          paidAt: {
            gte: monthStartedAt,
            lt: now,
          },
        },

        _sum: {
          amount: true,
        },
      }),
    ]);

    const newCustomersByCafe = new Map(
      newCustomerGroups.map((group) => [
        group.cafeId,
        group._count._all,
      ]),
    );

    const activityByCafe = new Map<
      string,
      {
        loyaltyEventsLast30Days: number;
        lastActivityAt: Date | null;
      }
    >();

    for (const transaction of recentActivityRows) {
      const cafeId = transaction.customer.cafeId;

      const existing = activityByCafe.get(cafeId);

      if (!existing) {
        activityByCafe.set(cafeId, {
          loyaltyEventsLast30Days: 1,
          lastActivityAt: transaction.createdAt,
        });

        continue;
      }

      existing.loyaltyEventsLast30Days += 1;

      if (
        !existing.lastActivityAt ||
        transaction.createdAt >
          existing.lastActivityAt
      ) {
        existing.lastActivityAt =
          transaction.createdAt;
      }
    }

    const normalized = cafes.map((cafe) => {
      const recentActivity =
        activityByCafe.get(cafe.id);

      const loyaltyEventsLast30Days =
        recentActivity?.loyaltyEventsLast30Days ??
        0;

      const lastActivityAt =
        recentActivity?.lastActivityAt ?? null;

      const businessAgeDays = Math.floor(
        (now.getTime() -
          cafe.createdAt.getTime()) /
          (1000 * 60 * 60 * 24),
      );

      const attentionReasons: string[] = [];

      if (
        !cafe.isActive ||
        cafe.subscriptionStatus === "SUSPENDED"
      ) {
        attentionReasons.push("SUSPENDED");
      }

      if (
        cafe.subscriptionStatus === "PAST_DUE"
      ) {
        attentionReasons.push("PAST_DUE");
      }

      if (!cafe.user) {
        attentionReasons.push("MISSING_OWNER");
      }

      if (
        cafe.subscriptionStatus === "TRIAL" &&
        cafe.trialEndsAt
      ) {
        const daysUntilTrialEnds =
          differenceInDays(
            cafe.trialEndsAt,
            now,
          );

        if (
          daysUntilTrialEnds >= 0 &&
          daysUntilTrialEnds <= 7
        ) {
          attentionReasons.push(
            "TRIAL_ENDING_SOON",
          );
        }
      }

      if (
        businessAgeDays >= 30 &&
        loyaltyEventsLast30Days === 0
      ) {
        attentionReasons.push(
          "NO_ACTIVITY_30D",
        );
      }

      return {
        ...cafe,
        ...getDashboardPalette(cafe),

        monthlyPrice:
          cafe.monthlyPrice?.toNumber() ?? 0,

        newCustomersThisMonth:
          newCustomersByCafe.get(cafe.id) ?? 0,

        operations: {
          loyaltyEventsLast30Days,

          lastActivityAt:
            lastActivityAt?.toISOString() ??
            null,

          needsAttention:
            attentionReasons.length > 0,

          attentionReasons,
        },
      };
    });

    const totalMembers = normalized.reduce(
      (total, cafe) =>
        total + cafe._count.customers,
      0,
    );

    const activeBusinessIds = new Set(
      activeBusinessGroups.map(
        (transaction) =>
          transaction.customer.cafeId,
      ),
    );

    /*
     * Temporary compatibility fields.
     * The old revenue UI is being removed from Studio.
     */
    const monthlyRevenue = normalized.reduce(
      (total, cafe) => {
        if (
          cafe.subscriptionStatus ===
            "ACTIVE" &&
          cafe.isActive
        ) {
          return total + cafe.monthlyPrice;
        }

        return total;
      },
      0,
    );

    const expectedRevenue = normalized.reduce(
      (total, cafe) => {
        if (
          cafe.subscriptionStatus !==
            "CANCELLED" &&
          cafe.subscriptionStatus !==
            "SUSPENDED"
        ) {
          return total + cafe.monthlyPrice;
        }

        return total;
      },
      0,
    );

    return NextResponse.json({
      generatedAt: now.toISOString(),

      cafes: normalized,

      summary: {
        totalCafes: normalized.length,

        cafeCount: normalized.filter(
          (cafe) =>
            cafe.businessType === "CAFE",
        ).length,

        barbershopCount: normalized.filter(
          (cafe) =>
            cafe.businessType ===
            "BARBERSHOP",
        ).length,

        activeCafes: normalized.filter(
          (cafe) =>
            cafe.subscriptionStatus ===
              "ACTIVE" &&
            cafe.isActive,
        ).length,

        trialCafes: normalized.filter(
          (cafe) =>
            cafe.subscriptionStatus ===
            "TRIAL",
        ).length,

        suspendedCafes: normalized.filter(
          (cafe) =>
            cafe.subscriptionStatus ===
              "SUSPENDED" ||
            !cafe.isActive,
        ).length,

        pastDueCafes: normalized.filter(
          (cafe) =>
            cafe.subscriptionStatus ===
            "PAST_DUE",
        ).length,

        totalMembers,

        newMembersThisMonth:
          normalized.reduce(
            (total, cafe) =>
              total +
              cafe.newCustomersThisMonth,
            0,
          ),

        activeMembersThisMonth:
          activeCustomerGroups.length,

        loyaltyEventsThisMonth,

        rewardsRedeemedThisMonth,

        activeBusinessesThisMonth:
          activeBusinessIds.size,

        needsAttentionBusinesses:
          normalized.filter(
            (cafe) =>
              cafe.operations.needsAttention,
          ).length,

        moneyCollectedThisMonth:
          paymentsThisMonth._sum.amount?.toNumber() ??
          0,

        monthlyRevenue,

        expectedRevenue,
      },
    });
  } catch (error) {
    console.error(
      "GET Studio cafés error:",
      error,
    );

    return NextResponse.json(
      {
        message:
          "Failed to load cafés.",
      },
      {
        status: 500,
      },
    );
  }
}

export async function POST(
  request: NextRequest,
) {
  const admin = await requireSuperAdmin(
    request.headers,
  );

  if (!admin) {
    return NextResponse.json(
      { message: "Forbidden." },
      { status: 403 },
    );
  }

  try {
    if (request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({ message: "Invalid request origin." }, { status: 403 });
    const body = await request.json();

    const cafeName =
      typeof body.cafeName === "string"
        ? body.cafeName.trim()
        : "";

    const requestedSlug =
      typeof body.slug === "string"
        ? body.slug.trim()
        : "";

    const ownerName =
      typeof body.ownerName === "string"
        ? body.ownerName.trim()
        : "";

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const password =
      typeof body.password === "string"
        ? body.password
        : "";

    const businessType =
      body.businessType === undefined
        ? BusinessType.CAFE
        : typeof body.businessType ===
              "string" &&
            Object.values(
              BusinessType,
            ).includes(
              body.businessType as BusinessType,
            )
          ? (body.businessType as BusinessType)
          : null;

    const pharmacy = businessType === "PHARMACY";
    const pharmacySettings = pharmacy ? z.object({
      branches: z.array(z.string().trim().min(1).max(80)).min(1).max(50)
        .refine(names => new Set(names.map(name => name.toLowerCase())).size === names.length),
      cashiersPerBranch: z.number().int().min(1).max(5),
    }).safeParse(body.pharmacy) : null;
    if (pharmacySettings && (!pharmacySettings.success || body.storeLimit !== pharmacySettings.data.branches.length)) {
      return NextResponse.json({ message: "Enter a unique name for each branch and a cashier limit from 1 to 5." }, { status: 400 });
    }
    const firey = businessType === "RESTAURANT" &&
      (isFireyNashName(cafeName) || createSlug(requestedSlug) === fireyNashBrand.slug);
    const minimumStores = firey ? fireyNashBrand.branches.length : 1;
    const storeLimit = body.storeLimit ?? minimumStores;
    if (!Number.isSafeInteger(storeLimit) || storeLimit < minimumStores || storeLimit > 2147483647) {
      return NextResponse.json({ message: `Enter a whole number of stores, at least ${minimumStores}.` }, { status: 400 });
    }

    const loyaltyMode = pharmacy ? "STAMPS" : firey ? "POINTS" : body.loyaltyMode ?? (businessType === "PILATES" ? "HYBRID" : (businessType === "RESTAURANT" || businessType === "WOMENS_SALON") ? "POINTS" : "STAMPS");
    const rate = earningRateSchema.safeParse(body.pointsPerHundred ?? "10");
    const period = body.billingPeriod;
    if ((loyaltyMode !== "STAMPS" && loyaltyMode !== "POINTS" && loyaltyMode !== "HYBRID") || !rate.success ||
        (period !== undefined && period !== "MONTHLY" && period !== "YEARLY") ||
        (isRestaurantPalette(body.theme) && businessType !== "RESTAURANT")) {
      return NextResponse.json({ message: "Choose valid loyalty, subscription and theme settings." }, { status: 400 });
    }
    const restaurantCategory = businessType === "RESTAURANT" ? (firey ? "FRIED_CHICKEN" : body.restaurantCategory ?? "OTHER") as RestaurantCategory : null;
    if (restaurantCategory !== null && !Object.values(RestaurantCategory).includes(restaurantCategory)) {
      return NextResponse.json({ message: "Choose a valid food category." }, { status: 400 });
    }
    const defaultRewardName = restaurantCategory ? restaurantCategories[restaurantCategory].reward
      : businessType ? getBusinessTerminology(businessType).defaultRewardName : "";

    const rewardName =
      typeof body.rewardName === "string"
        ? body.rewardName.trim()
        : defaultRewardName;

    const rewardTarget = Number(
      body.rewardTarget ?? 7,
    );

    const monthlyPrice = Number(
      body.monthlyPrice ?? branchQuote(storeLimit, "MONTHLY"),
    );

    if (!businessType) {
      return NextResponse.json(
        {
          message:
            "Select a valid business type.",
        },
        {
          status: 400,
        },
      );
    }

    if (
      !cafeName ||
      !ownerName ||
      !email ||
      !password
    ) {
      return NextResponse.json(
        {
          message:
            "Business name, account name, email, and password are required.",
        },
        {
          status: 400,
        },
      );
    }

    if (!z.email().safeParse(email).success) {
      return NextResponse.json(
        {
          message:
            "Enter a valid email address.",
        },
        {
          status: 400,
        },
      );
    }

    if (!isStrongPassword(password)) {
      return NextResponse.json(
        {
          message: passwordRequirements,
        },
        {
          status: 400,
        },
      );
    }

    if (
      !Number.isInteger(rewardTarget) ||
      rewardTarget < 2 ||
      rewardTarget > 30
    ) {
      return NextResponse.json(
        {
          message:
            "Reward visit must be between 2 and 30.",
        },
        {
          status: 400,
        },
      );
    }

    if (
      !Number.isFinite(monthlyPrice) ||
      monthlyPrice < 0
    ) {
      return NextResponse.json(
        {
          message:
            "Monthly price must be a valid positive number.",
        },
        {
          status: 400,
        },
      );
    }

    const slug = firey ? fireyNashBrand.slug : createSlug(
      requestedSlug || cafeName,
    );

    const milestone = body.milestoneAt != null;
    if (milestone && (loyaltyMode !== "STAMPS" || !validMilestone(body, rewardTarget - 1))) {
      return NextResponse.json({message:"Choose a milestone before the final stamp, a short badge and a reward."},{status:400});
    }
    if (!slug) {
      return NextResponse.json(
        {
          message:
            "A valid slug is required.",
        },
        {
          status: 400,
        },
      );
    }

    const [
      existingCafe,
      existingUser,
    ] = await Promise.all([
      prisma.cafe.findUnique({
        where: {
          slug,
        },

        select: {
          id: true,
        },
      }),

      prisma.user.findUnique({
        where: {
          email,
        },

        select: {
          id: true,
        },
      }),
    ]);

    if (existingCafe) {
      return NextResponse.json(
        {
          message:
            "A business already exists with this slug.",
        },
        {
          status: 409,
        },
      );
    }

    if (existingUser) {
      return NextResponse.json(
        {
          message:
            "An account already exists with this email.",
        },
        {
          status: 409,
        },
      );
    }

    const now = new Date();

    const trialEndsAt = new Date(now);

    trialEndsAt.setDate(
      trialEndsAt.getDate() +
        TRIAL_DAYS,
    );

    const savedTheme = dashboardThemeOptions
      .find(option => option.value === body.theme)?.value ?? (businessType === "WOMENS_SALON" ? "ROSE_GOLD" : DEFAULT_DASHBOARD_THEME);
    const theme = pharmacy ? (savedTheme === APPLE_GREEN_DASHBOARD_THEME ? APPLE_GREEN_DASHBOARD_THEME : PHARMACY_PURPLE_DASHBOARD_THEME) : firey && !isRestaurantPalette(savedTheme) ? "RED_ORANGE_DARK" : savedTheme === PHARMACY_PURPLE_DASHBOARD_THEME ? DEFAULT_DASHBOARD_THEME : savedTheme;

    if (theme === "ROSE_GOLD" && businessType !== "WOMENS_SALON") return NextResponse.json({ message: "Rose Gold requires Women’s Salon." }, { status: 400 });
    if (theme === "BLACK_GOLD" && businessType !== "BARBERSHOP" && slug !== "luxurious-phone") {
      return NextResponse.json({ error: "Black & Gold is a barbershop theme." }, { status: 400 });
    }
    const preset = matchesOjaPreset(businessType, loyaltyMode, cafeName);
    if (process.env.VERCEL_ENV === "production" && loyaltyMode === "HYBRID" && (slug !== "oja" || !preset)) {
      return NextResponse.json({message:"Hybrid pilot requires Pilates Studio, name OJA and slug oja."},{status:400});
    }
    const cardTheme = isRestaurantPalette(theme) || theme === "BLACK_GOLD" ? theme : getDefaultBusinessTheme(businessType);
    const useFireyPalette = firey && cardTheme === "RED_ORANGE_DARK";
    const [primaryColor, secondaryColor, backgroundColor] = useFireyPalette
      ? FIREY_NASH_COLORS : getBusinessThemeColors(cardTheme, businessType);

    const baseDashboardTheme = theme === APPLE_GREEN_DASHBOARD_THEME || theme === PHARMACY_PURPLE_DASHBOARD_THEME ? DEFAULT_DASHBOARD_THEME : theme;
    const [dashboardPrimaryColor, dashboardSecondaryColor, dashboardBackgroundColor] = useFireyPalette
      ? FIREY_NASH_COLORS : pharmacy ? PHARMACY_COLORS : getDashboardThemeColors(baseDashboardTheme);

    const ownerId = randomUUID();
    const credential = await newCredentialAccount(ownerId, password);
    const cafe =
      await prisma.cafe.create({
        data: {
          name: cafeName,
          slug,
          businessType,
          ...(pharmacy && { spendingTrackingEnabled: false }),
          loyaltyMode,
          ...(loyaltyMode==="HYBRID" && {hybrid:{create:{rules: preset ? oja : starter}},locations:{create:{name:"Main studio"}}}),
          restaurantCategory,
          pointsPerHundred: rate.data,
          proposedBillingPeriod: period,
          storeLimit,
          ...(pharmacySettings?.success && {
            pharmacyCashiersPerBranch: pharmacySettings.data.cashiersPerBranch,
            locations: { create: pharmacySettings.data.branches.map(name => ({ name })) },
          }),
          ...(firey && {
            logoUrl: fireyNashBrand.logo,
            instagramUrl: fireyNashBrand.instagramUrl,
            locations: { create: [...fireyNashBrand.branches] },
          }),

          feedbackEnabled:
            businessType !==
            BusinessType.BARBERSHOP,

          theme: cardTheme,
          primaryColor,
          secondaryColor,
          backgroundColor,
          dashboardTheme: baseDashboardTheme,
          dashboardPrimaryColor,
          dashboardSecondaryColor,
          dashboardBackgroundColor,
          ...((theme === PHARMACY_PURPLE_DASHBOARD_THEME || theme === APPLE_GREEN_DASHBOARD_THEME) && dashboardPaletteUpdate({ theme })),

          rewardTarget,

          rewardName:
            rewardName ||
            defaultRewardName,

          ...(milestone && {milestoneAt:body.milestoneAt, milestoneReward:body.milestoneReward.trim(),
            milestoneLabel:body.milestoneLabel, feedbackRewardEnabled:false}),
          ...(slug === "rony-el-soury" && businessType === "WOMENS_SALON" && {
            logoUrl: "/brands/rony-el-soury/logo.png",
          }),
          ...(slug === "luxurious-phone" && businessType === "OTHER" && {
            timezone:"Asia/Amman",logoUrl:"/brands/luxurious-phone/icon.webp",
            locations:{create:{name:"Yazid Bin Al Hareth St · Dahiyat Al Yasmeen · Amman"}},
            googleReviewUrl:"https://www.google.com/maps/search/?api=1&query=Luxurious+phone",
          }),
          ...(slug === "cut-n-shave" && businessType === "BARBERSHOP" && {
            timezone:"Asia/Amman", logoUrl:"/brands/cut-n-shave/logo.webp",
            locations:{create:{name:"Yazid Bin Al Hareth St · Dahiyat Al Yasmeen · Amman"}},
            googleReviewUrl:"https://www.google.com/maps/search/?api=1&query=CUT%20N%27%20SHAVE&query_place_id=ChIJMRcdFyChHBURUes_Ly18mfo",
          }),
          ...(preset && {
            timezone: "Africa/Cairo",
            logoUrl: oja.standard.logo,
            primaryColor: oja.standard.ink,
            secondaryColor: oja.standard.accent,
            backgroundColor: oja.standard.paper,
            dashboardPrimaryColor: oja.standard.ink,
            dashboardSecondaryColor: oja.standard.accent,
            dashboardBackgroundColor: oja.standard.paper,
            rewardTarget: oja.target,
            rewardName: oja.milestones.find(m => m.stamp === oja.target)?.name ?? defaultRewardName,
            pointsPerHundred: oja.rate,
          }),
          subscriptionStatus:
            "TRIAL",

          trialStartedAt: now,

          trialEndsAt,

          monthlyPrice,

          isActive: true,
          user: {
            create: {
              id: ownerId,
              name: ownerName,
              email,
              role: "CAFE_ADMIN",
              accounts: { create: credential },
            },
          },
        },
        include: { user: { select: { id: true, name: true, email: true } } },
      });

    const { user, ...business } = cafe;
    return NextResponse.json(
      {
        cafe: {
          ...business,
          ...getDashboardPalette(business),
          monthlyPrice: business.monthlyPrice?.toNumber() ?? 0,
        },
        user,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error(
      "POST Studio café error:",
      error,
    );

    if (
      error instanceof
        Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        {
          message:
            "That business slug or login email already exists.",
        },
        {
          status: 409,
        },
      );
    }

    return NextResponse.json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Failed to create business.",
      },
      {
        status: 500,
      },
    );
  }
}
