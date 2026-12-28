import { ownerMilestonePatch } from "@/lib/business/milestone";
import { dashboardPaletteUpdate, dashboardPaletteSelect } from "@/lib/business/dashboard-palette";
import { getDashboardThemeColors, isRestaurantPalette } from "@/lib/cafe-theme";
import { prisma } from "@/lib/prisma";

import { validateCafeSettingsPatch } from "./validation";

export async function updateCafeSettings(
  cafeId: string,
  body: Record<string, unknown>,
  current: Parameters<typeof ownerMilestonePatch>[1],
) {
  const { theme, primaryColor, secondaryColor, backgroundColor, ...settings } = validateCafeSettingsPatch(body);

  const rule = ownerMilestonePatch(body,current);
  const restaurantTheme = isRestaurantPalette(theme);
  const blackGold = theme === "BLACK_GOLD";
  const cardColors = restaurantTheme || blackGold ? getDashboardThemeColors(theme) : null;
  const cafe = await prisma.cafe.update({
    where: {
      id: cafeId,
      ...(settings.rewardTarget != null && current && { milestoneAt: current.milestoneAt }),
      ...(restaurantTheme && { businessType: "RESTAURANT" }),
      ...(theme === "PHARMACY_PURPLE" && { businessType: "PHARMACY" }),
      ...(theme === "ROSE_GOLD" && { businessType: "WOMENS_SALON" }),
      ...(blackGold && { OR: [{ businessType: "BARBERSHOP" as const }, { slug: "luxurious-phone" }] }),
    },
    data: {
      ...rule, ...settings, ...dashboardPaletteUpdate({ theme, primaryColor, secondaryColor, backgroundColor }),
      ...(cardColors && (restaurantTheme || blackGold) && {
        theme, primaryColor: cardColors[0], secondaryColor: cardColors[1], backgroundColor: cardColors[2],
      }),
    },
    select: {
      id: true,
      name: true,
      slug: true,
      businessType: true,
      loyaltyMode: true,
      restaurantCategory: true,
      updatedAt: true,
      logoUrl: true,
      theme: true,

      primaryColor: true,
      secondaryColor: true,
      backgroundColor: true,
      ...dashboardPaletteSelect,

      milestoneAt:true, milestoneReward:true, milestoneLabel:true, rewardTarget: true,
      rewardName: true,
      rewardDescription: true,
      eligiblePurchaseDescription: true,
      minimumPurchaseAmount: true,
      spendingTrackingEnabled: true,

      feedbackEnabled: true,
      feedbackRewardEnabled: true,
      googleReviewUrl: true,

      timezone: true,
      birthdayRewardsEnabled: true,
      birthdayRewardName: true,
      birthdayRewardDescription: true,
      birthdayPurchaseRequirement: true,
      birthdayValidityDays: true,
      birthdayReminderEnabled: true,
      birthdayReminderDaysBefore: true,
      birthdayDayMessageEnabled: true,
      birthdayFriendDiscountEnabled: true,
      birthdayOneFriendDiscount: true,
      birthdayGroupDiscount: true,

      subscriptionStatus: true,
      trialStartedAt: true,
      trialEndsAt: true,
      subscriptionStartedAt: true,
      subscriptionEndsAt: true,
      monthlyPrice: true,

      isActive: true,
    },
  });

  return cafe;
}
