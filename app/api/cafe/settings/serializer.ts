import { isSpendingTrackingEnabled } from "@/lib/business/spending-tracking";
import { getRewardName } from "@/lib/business/terminology";
import { getDashboardPalette } from "@/lib/business/dashboard-palette";
import {
  BusinessType,
  CafeTheme,
  LoyaltyMode,
  RestaurantCategory,
  Prisma,
  SubscriptionStatus,
} from "@prisma/client";

export type CafeSettingsRecord = Parameters<typeof getDashboardPalette>[0] & {
  id: string;
  name: string;
  slug: string;
  businessType: BusinessType;
  loyaltyMode?: LoyaltyMode;
  restaurantCategory?: RestaurantCategory | null;
  logoUrl: string | null;
  theme: CafeTheme;

  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;

  milestoneAt?:number|null; milestoneReward?:string|null; milestoneLabel?:string|null;
  rewardTarget: number;
  rewardName: string;
  rewardDescription: string | null;
  eligiblePurchaseDescription: string | null;
  minimumPurchaseAmount: Prisma.Decimal | null;
  spendingTrackingEnabled: boolean;

  feedbackEnabled: boolean | null;
  feedbackRewardEnabled: boolean;
  googleReviewUrl: string | null;

  timezone: string;
  birthdayRewardsEnabled: boolean;
  birthdayRewardName: string | null;
  birthdayRewardDescription: string | null;
  birthdayPurchaseRequirement: string | null;
  birthdayValidityDays: number;
  birthdayReminderEnabled: boolean;
  birthdayReminderDaysBefore: number;
  birthdayDayMessageEnabled: boolean;
  birthdayFriendDiscountEnabled: boolean;
  birthdayOneFriendDiscount: number;
  birthdayGroupDiscount: number;

  subscriptionStatus: SubscriptionStatus;
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
  subscriptionStartedAt: Date | null;
  subscriptionEndsAt: Date | null;
  monthlyPrice: Prisma.Decimal | null;

  isActive: boolean;
};

export function serializeCafeSettings(cafe: CafeSettingsRecord) {
  return {
    id: cafe.id,
    name: cafe.name,
    slug: cafe.slug,
    businessType: cafe.businessType,
    loyaltyMode: cafe.loyaltyMode,
    restaurantCategory: cafe.restaurantCategory,
    logoUrl: cafe.logoUrl,
    ...getDashboardPalette(cafe),

    spendingTrackingEnabled: isSpendingTrackingEnabled(cafe),
    milestoneAt:cafe.milestoneAt, milestoneReward:cafe.milestoneReward, milestoneLabel:cafe.milestoneLabel,
    rewardTarget: cafe.rewardTarget,
    rewardName: getRewardName(cafe),
    rewardDescription: cafe.rewardDescription,
    eligiblePurchaseDescription:
      cafe.eligiblePurchaseDescription,

    minimumPurchaseAmount:
      cafe.minimumPurchaseAmount?.toString() ?? null,

    feedbackEnabled:
      cafe.feedbackEnabled ??
      cafe.businessType === BusinessType.CAFE,
    feedbackRewardEnabled: cafe.loyaltyMode !== "POINTS" && cafe.feedbackRewardEnabled,
    googleReviewUrl: cafe.googleReviewUrl,

    timezone: cafe.timezone,
    birthdayRewardsEnabled: cafe.birthdayRewardsEnabled,
    birthdayRewardName: cafe.birthdayRewardName,
    birthdayRewardDescription:
      cafe.birthdayRewardDescription,
    birthdayPurchaseRequirement:
      cafe.birthdayPurchaseRequirement,
    birthdayValidityDays: cafe.birthdayValidityDays,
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

    subscriptionStatus: cafe.subscriptionStatus,

    trialStartedAt:
      cafe.trialStartedAt?.toISOString() ?? null,

    trialEndsAt:
      cafe.trialEndsAt?.toISOString() ?? null,

    subscriptionStartedAt:
      cafe.subscriptionStartedAt?.toISOString() ?? null,

    subscriptionEndsAt:
      cafe.subscriptionEndsAt?.toISOString() ?? null,

    monthlyPrice:
      cafe.monthlyPrice?.toString() ?? null,

    isActive: cafe.isActive,
  };
}
