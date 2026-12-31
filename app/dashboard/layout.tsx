import { DashboardLanguageProvider } from "@/components/language/LanguageToggle";
import { after } from "next/server";
import { isSpendingTrackingEnabled } from "@/lib/business/spending-tracking";
import { pharmacyProcessingEnabled } from "@/lib/pharmacy/config";
import { ReactNode } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import DashboardShell from "@/components/dashboard/DashboardShell";
import BarberDashboardShell from "@/components/dashboard/barber/BarberDashboardShell";
import CafeThemeProvider from "@/components/theme/CafeThemeProvider";
import { getDashboardPalette } from "@/lib/business/dashboard-palette";
import { requireAuth } from "@/lib/require-auth";

type Props = {
  children: ReactNode;
};

function serializeDate(date: Date | null) {
  return date ? date.toISOString() : null;
}

export default async function DashboardLayout({
  children,
}: Props) {
  const authData = await requireAuth(await headers());

  if (!authData) {
    redirect("/login");
  }

  if (
    authData.isSuperAdmin ||
    !authData.cafe ||
    !authData.cafeId
  ) {
    redirect("/studio");
  }

  const cafe = authData.cafe;
  const { theme, ...palette } = getDashboardPalette(cafe);
  const Shell =
    cafe.businessType === "BARBERSHOP" && cafe.loyaltyMode !== "POINTS"
      ? BarberDashboardShell
      : DashboardShell;

  if (!cafe.isActive) {
    redirect("/login");
  }

  // Refresh registered POINT passes once after the header and icon release.
  if (cafe.slug === "point" && process.env.VERCEL_ENV === "production" && Date.now() < Date.UTC(2027, 1, 1)) {
    after(async () => {
      try {
        const { walletRedis, refreshBusinessWalletMembers } = await import("@/lib/wallet/updates");
        const key = "beloyal:wallet:release:point-header-v3:" + cafe.id;
        const redis = walletRedis();
        if (!await redis.set(key, "running", { nx: true, ex: 600 })) return;
        const result = await refreshBusinessWalletMembers(cafe.id, true);
        if (!result.failures && !result.appleFailed) await redis.set(key, "done", { ex: 40 * 86400 });
      } catch { console.warn("POINT artwork refresh incomplete"); }
    });
  }

  // Run once from the salon's authenticated dashboard for already installed passes.
  if (cafe.slug === "rony-el-soury" && process.env.VERCEL_ENV === "production" && Date.now() < Date.UTC(2027, 0, 15)) {
    after(async () => {
      try {
        const { walletRedis, refreshBusinessWalletMembers } = await import("@/lib/wallet/updates");
        const key = "beloyal:wallet:release:rony-reward-availability-v7:" + cafe.id;
        const redis = walletRedis();
        if (!await redis.set(key, "running", { nx: true, ex: 600 })) return;
        const { prisma } = await import("@/lib/prisma");
        const salon = await prisma.cafe.findUniqueOrThrow({ where: { id: cafe.id, slug: "rony-el-soury" } });
        const { getWalletNotificationSettings } = await import("@/lib/wallet/notification-settings");
        const { updateGoogleWalletClass } = await import("@/lib/wallet/google");
        const [brand, sync] = await Promise.allSettled([
          getWalletNotificationSettings(salon.id).then(settings => updateGoogleWalletClass(salon, settings)),
          refreshBusinessWalletMembers(salon.id),
        ]);
        if (brand.status === "fulfilled" && sync.status === "fulfilled" && !sync.value.failures && !sync.value.appleFailed) {
          await redis.set(key, "done", { ex: 30 * 86400 });
        } else console.warn("Salon pass refresh incomplete");
      } catch { console.error("Could not refresh the salon Wallet artwork"); }
    });
  }

  return (
    <DashboardLanguageProvider salon={cafe.slug === "rony-el-soury"}>
    <CafeThemeProvider
      themeName={theme}
      userRole={authData.isCashier ? "CASHIER" : "CAFE_ADMIN"}
      accountEmail={authData.user.email}
      pharmacyEnabled={cafe.businessType === "PHARMACY" && pharmacyProcessingEnabled(cafe.slug)}
      cafe={{
        id: cafe.id,
        name: cafe.name,
        slug: cafe.slug,
        businessType: cafe.businessType,
        loyaltyMode: cafe.loyaltyMode,
        restaurantCategory: cafe.restaurantCategory,
        logoUrl: cafe.logoUrl,
        ...palette,

        spendingTrackingEnabled: isSpendingTrackingEnabled(cafe),
        milestoneAt: cafe.milestoneAt, milestoneReward: cafe.milestoneReward, milestoneLabel: cafe.milestoneLabel, rewardTarget: cafe.rewardTarget,
        rewardName: cafe.rewardName,
        rewardDescription:
          cafe.rewardDescription,
        eligiblePurchaseDescription:
          cafe.eligiblePurchaseDescription,
        minimumPurchaseAmount:
          cafe.minimumPurchaseAmount?.toString() ??
          null,

        feedbackEnabled:
          cafe.feedbackEnabled ??
          cafe.businessType === "CAFE",
        feedbackRewardEnabled:
          cafe.loyaltyMode !== "POINTS" && cafe.feedbackRewardEnabled,
        googleReviewUrl: cafe.googleReviewUrl,

        timezone: cafe.timezone,
        birthdayRewardsEnabled:
          cafe.birthdayRewardsEnabled,
        birthdayRewardName:
          cafe.birthdayRewardName,
        birthdayRewardDescription:
          cafe.birthdayRewardDescription,
        birthdayPurchaseRequirement:
          cafe.birthdayPurchaseRequirement,
        birthdayValidityDays:
          cafe.birthdayValidityDays,
        birthdayReminderEnabled:
          cafe.birthdayReminderEnabled,
        birthdayReminderDaysBefore:
          cafe.birthdayReminderDaysBefore,
        birthdayDayMessageEnabled:
          cafe.birthdayDayMessageEnabled,
        birthdayFriendDiscountEnabled:
          cafe.birthdayFriendDiscountEnabled,
        birthdayOneFriendDiscount:
          cafe.birthdayOneFriendDiscount,
        birthdayGroupDiscount:
          cafe.birthdayGroupDiscount,

        subscriptionStatus:
          cafe.subscriptionStatus,

        trialStartedAt: serializeDate(
          cafe.trialStartedAt
        ),
        trialEndsAt: serializeDate(cafe.trialEndsAt),
        subscriptionStartedAt: serializeDate(
          cafe.subscriptionStartedAt
        ),
        subscriptionEndsAt: serializeDate(
          cafe.subscriptionEndsAt
        ),

        monthlyPrice:
          cafe.monthlyPrice?.toString() ?? null,

        isActive: cafe.isActive,
      }}
    >
      <Shell>{children}</Shell>
    </CafeThemeProvider>
    </DashboardLanguageProvider>
  );
}
