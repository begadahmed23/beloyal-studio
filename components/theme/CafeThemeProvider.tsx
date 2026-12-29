"use client";
import { JordanLanguage } from "@/components/language/LanguageToggle";
import { isJordan as usesJordanArabic } from "@/lib/business/jordan";
import type { BusinessType, LoyaltyMode, RestaurantCategory } from "@prisma/client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";

import {
  CafeThemeConfig,
  DashboardThemeName,
  getBusinessTheme,
  getDashboardTheme,
} from "@/lib/cafe-theme";

export type CafeSettings = {
  id: string;
  name: string;
  slug: string;
  businessType: BusinessType;
  loyaltyMode?: LoyaltyMode;
  restaurantCategory?: RestaurantCategory | null;
  logoUrl: string | null;
  hasDashboardPalette: boolean;
  primaryColor: string | null;
  secondaryColor: string | null;
  backgroundColor: string | null;

  milestoneAt?: number | null; milestoneReward?: string | null; milestoneLabel?: string | null; rewardTarget: number;
  rewardName: string;
  rewardDescription: string | null;
  eligiblePurchaseDescription: string | null;
  minimumPurchaseAmount: string | null;
  spendingTrackingEnabled: boolean;

  feedbackEnabled: boolean;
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

  subscriptionStatus:
    | "TRIAL"
    | "ACTIVE"
    | "PAST_DUE"
    | "SUSPENDED"
    | "CANCELLED";

  trialStartedAt: string | null;
  trialEndsAt: string | null;
  subscriptionStartedAt: string | null;
  subscriptionEndsAt: string | null;

  monthlyPrice: string | null;
  isActive: boolean;
};

type CafeThemeContextValue = {
  themeName: DashboardThemeName;
  userRole: "CAFE_ADMIN" | "CASHIER";
  accountEmail: string;
  pharmacyEnabled: boolean;
  savedThemeName: DashboardThemeName;
  theme: CafeThemeConfig;
  cafe: CafeSettings;

  setPreviewTheme: (themeName: DashboardThemeName) => void;
  resetPreviewTheme: () => void;

  applySavedSettings: (
    cafe: CafeSettings,
    themeName: DashboardThemeName,
  ) => void;
};

const CafeThemeContext =
  createContext<CafeThemeContextValue | null>(null);

const KATO_DASHBOARD_THEME: CafeThemeConfig = {
  pageBackground: "#F4F7FA",
  surface: "#FFFFFF",
  surfaceRaised: "#EEF3F7",
  border: "rgba(16, 43, 73, 0.12)",

  textPrimary: "#0A223E",
  textSecondary: "#43536A",
  textMuted: "#7F8DA0",

  accent: "#102B49",
  accentHover: "#16395C",
  accentSoft: "rgba(16, 43, 73, 0.08)",
  accentText: "#FFFFFF",

  success: "#497563",
  warning: "#B48749",
  danger: "#B95E58",

  inputBackground: "#FFFFFF",
  inputBorder: "rgba(16, 43, 73, 0.14)",

  buttonText: "#FFFFFF",
  cardShadow: "0 22px 60px rgba(16, 43, 73, 0.10)",

  radiusLarge: "30px",
  radiusMedium: "18px",
};

function isKatoCafe(cafe: CafeSettings) {
  const normalizedName = cafe.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  return (
    cafe.slug.toLowerCase().includes("kato") ||
    normalizedName.includes("kato")
  );
}

const KEKA_DASHBOARD_THEME: CafeThemeConfig = {
  pageBackground: "#4A0D10",
  surface: "#641417",
  surfaceRaised: "#741A1D",
  border: "rgba(244, 229, 198, 0.14)",

  textPrimary: "#FFF6E6",
  textSecondary: "#F4E5C6",
  textMuted: "rgba(244, 229, 198, 0.62)",

  accent: "#F4E5C6",
  accentHover: "#FFF6E6",
  accentSoft: "rgba(244, 229, 198, 0.11)",
  accentText: "#4A0D10",

  success: "#AFC7A7",
  warning: "#E5BD79",
  danger: "#F09A92",

  inputBackground: "#551013",
  inputBorder: "rgba(244, 229, 198, 0.18)",

  buttonText: "#4A0D10",
  cardShadow: "0 22px 60px rgba(32, 3, 5, 0.22)",

  radiusLarge: "30px",
  radiusMedium: "18px",
};

function isKekaCafe(cafe: CafeSettings) {
  const normalizedName = cafe.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  return (
    cafe.slug.toLowerCase().includes("keka") ||
    normalizedName.includes("keka")
  );
}

const DASHBOARD_REFRESH_AFTER_HIDDEN_MS = 30_000;
const DASHBOARD_REFRESH_THROTTLE_MS = 10_000;

type Props = {
  themeName: DashboardThemeName;
  cafe: CafeSettings;
  userRole: "CAFE_ADMIN" | "CASHIER";
  accountEmail: string;
  pharmacyEnabled?: boolean;
  children: ReactNode;
};

export default function CafeThemeProvider({
  themeName,
  cafe,
  userRole,
  accountEmail,
  pharmacyEnabled = false,
  children,
}: Props) {
  const router = useRouter();

  const hiddenAtRef = useRef<number | null>(null);
  const lastRefreshAtRef = useRef(0);

  const [currentCafe, setCurrentCafe] =
    useState<CafeSettings>(cafe);

  const [savedThemeName, setSavedThemeName] =
    useState<DashboardThemeName>(themeName);

  const [previewThemeName, setPreviewThemeName] =
    useState<DashboardThemeName | null>(null);

  const [receivedCafe, setReceivedCafe] = useState(cafe);
  const [receivedThemeName, setReceivedThemeName] = useState(themeName);

  if (receivedCafe !== cafe) {
    setReceivedCafe(cafe);
    setCurrentCafe(cafe);
  }

  if (receivedThemeName !== themeName) {
    setReceivedThemeName(themeName);
    setSavedThemeName(themeName);
    setPreviewThemeName(null);
  }

  useEffect(() => {
    const refreshAppData = () => {
      const now = Date.now();

      if (
        now - lastRefreshAtRef.current <
        DASHBOARD_REFRESH_THROTTLE_MS
      ) {
        return;
      }

      lastRefreshAtRef.current = now;
      router.refresh();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
        return;
      }

      if (document.visibilityState === "visible") {
        const hiddenAt = hiddenAtRef.current;

        hiddenAtRef.current = null;

        if (
          hiddenAt &&
          Date.now() - hiddenAt >=
            DASHBOARD_REFRESH_AFTER_HIDDEN_MS
        ) {
          refreshAppData();
        }
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        refreshAppData();
      }
    };

    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange,
    );

    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange,
      );
    };
  }, [router]);

  const setPreviewTheme = useCallback(
    (newThemeName: DashboardThemeName) => {
      setPreviewThemeName(newThemeName);
    },
    [],
  );

  const resetPreviewTheme = useCallback(() => {
    setPreviewThemeName(null);
  }, []);

  const applySavedSettings = useCallback(
    (
      updatedCafe: CafeSettings,
      updatedThemeName: DashboardThemeName,
    ) => {
      setCurrentCafe(updatedCafe);
      setSavedThemeName(updatedThemeName);
    },
    [],
  );

  const useLegacyPalette = !currentCafe.hasDashboardPalette && previewThemeName === null;
  const theme = useMemo(
    () =>
      useLegacyPalette && isKatoCafe(currentCafe)
        ? KATO_DASHBOARD_THEME
        : useLegacyPalette && isKekaCafe(currentCafe)
          ? KEKA_DASHBOARD_THEME
          : useLegacyPalette
            ? getBusinessTheme(savedThemeName, currentCafe.businessType, currentCafe)
            : getDashboardTheme(previewThemeName ?? savedThemeName, previewThemeName === null ? currentCafe : undefined),
    [
      previewThemeName,
      savedThemeName,
      currentCafe,
      useLegacyPalette,
    ],
  );

  const contextValue = useMemo(
    () => ({
      themeName: previewThemeName ?? savedThemeName,
      userRole,
      accountEmail,
      pharmacyEnabled,
      savedThemeName,
      theme,
      cafe: currentCafe,
      setPreviewTheme,
      resetPreviewTheme,
      applySavedSettings,
    }),
    [
      previewThemeName,
      userRole,
      accountEmail,
      pharmacyEnabled,
      savedThemeName,
      theme,
      currentCafe,
      setPreviewTheme,
      resetPreviewTheme,
      applySavedSettings,
    ],
  );

  return (
    <CafeThemeContext.Provider value={contextValue}>
      <JordanLanguage.Provider value={usesJordanArabic(currentCafe.slug)}>{children}</JordanLanguage.Provider>
    </CafeThemeContext.Provider>
  );
}

export function useOptionalCafeTheme() {
  return useContext(CafeThemeContext);
}

export function useCafeTheme() {
  const context = useOptionalCafeTheme();

  if (!context) {
    throw new Error(
      "useCafeTheme must be used inside CafeThemeProvider",
    );
  }

  return context;
}
