"use client";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";

import Link from "next/link";
import {
  ArrowRight,
  LoaderCircle,
  Monitor,
  ScanLine,
  UserRound,
  Users,
} from "lucide-react";
import {
  useEffect,
  useState,
} from "react";

import KatoMark from "@/components/brand/KatoMark";
import StoreJoinQRCodes from "@/components/dashboard/StoreJoinQRCodes";
import { useCafeTheme } from "@/components/theme/CafeThemeProvider";

type SummaryResponse = {
  summary: {
    totalCustomers: number;
    newToday: number;
  };
};

export default function CashierDashboardHome({ birthdays }: { birthdays?: React.ReactNode }) {
  const { t, arabic } = useBeLoyalLanguage();
  const { cafe, theme } = useCafeTheme();
  const isBarbershop =
    cafe.businessType === "BARBERSHOP";

  const normalizedCafeName = cafe.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const isKato =
    cafe.businessType === "CAFE" &&
    (cafe.slug.toLowerCase().includes("kato") || normalizedCafeName.includes("kato"));

  const [summary, setSummary] = useState({
    totalCustomers: 0,
    newToday: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadSummary() {
      try {
        const response = await fetch(
          "/api/cashier/members",
          { cache: "no-store" },
        );

        if (!response.ok) {
          return;
        }

        const data =
          (await response.json()) as SummaryResponse;

        if (active) {
          setSummary(data.summary);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadSummary();

    return () => {
      active = false;
    };
  }, []);

  const actions = [
    {
      label: isBarbershop ? t("View clients") : t("View members"),
      helper: cafe.loyaltyMode === "POINTS"
        ? cafe.slug === "point" ? (arabic ? "امسح كود العضوية أو ابحث بالاسم أو رقم الموبايل لتسجيل خدمة أو استبدال مكافأة." : "Scan the membership QR or search by name or phone to record a service or redeem a reward.")
        : cafe.slug === "rony-el-soury" ? (arabic ? "ابحث بالاسم أو رقم الموبايل لإضافة نقاط أو استبدال مكافأة." : "Scan a membership card to record purchases or redeem rewards.") : t("Record purchases. Scan the timed reward QR to redeem.")
        : isBarbershop
        ? t("Search clients, record visits, and redeem rewards")
        : t("Search members, add stamps, and redeem rewards"),
      href: "/dashboard/members",
      icon: UserRound,
      primary: true,
    },
    {
      label: t("Phone scanner"),
      helper: t("Scan a customer QR code using the camera"),
      href: "/dashboard/scanner/phone",
      icon: ScanLine,
    },
    {
      label: t("USB scanner"),
      helper: arabic ? "استخدم جهاز المسح عند الكاشير" : "Use the counter scanner",
      href: "/dashboard/scanner",
      desktopOnly: true,
      icon: Monitor,
    },
  ];

  return (
    <div className="space-y-7">
      {isKato ? (
        <section className="overflow-hidden rounded-[28px] border border-border bg-card p-5 shadow-[0_20px_55px_rgba(16,43,73,0.08)] sm:p-6">
          <div className="flex items-start justify-between gap-5">
            <div>
              <p className="text-[2rem] font-light leading-none tracking-[-0.07em] text-foreground">
                KATŌ
              </p>
              <p className="mt-2 text-[9px] font-semibold uppercase tracking-[0.32em] text-muted-foreground">
                Counter
              </p>

              <h2 className="mt-7 text-2xl font-semibold tracking-[-0.035em] text-foreground">
                Ready for the next customer.
              </h2>

              <p className="mt-2 text-sm text-muted-foreground">
                Search members, add stamps, and redeem rewards.
              </p>
            </div>

            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <KatoMark size={40} />
            </div>
          </div>
        </section>
      ) : (
        <section>
          <p
            className="text-sm font-medium"
            style={{ color: theme.textMuted }}
          >{t("Counter overview")}</p>

          <h2 className="mt-2 text-3xl font-semibold tracking-tight">
            {cafe.name}
          </h2>

          <p
            className="mt-2 text-sm"
            style={{ color: theme.textMuted }}
          >{t("Manage today's loyalty activity from the counter.")}</p>
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-2">
        <div
          className="rounded-[24px] border p-5"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.surface,
            boxShadow: theme.cardShadow,
          }}
        >
          <div className="flex items-center justify-between">
            <p
              className="text-sm"
              style={{ color: theme.textMuted }}
            >{t("Total customers")}</p>

            <Users
              size={18}
              style={{ color: theme.accent }}
            />
          </div>

          <p className="mt-5 text-3xl font-semibold tabular-nums">
            {loading ? (
              <LoaderCircle
                size={24}
                className="animate-spin"
              />
            ) : (
              summary.totalCustomers
            )}
          </p>
        </div>

        <div
          className="rounded-[24px] border p-5"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.surface,
            boxShadow: theme.cardShadow,
          }}
        >
          <div className="flex items-center justify-between">
            <p
              className="text-sm"
              style={{ color: theme.textMuted }}
            >{t("New today")}</p>

            <UserRound
              size={18}
              style={{ color: theme.accent }}
            />
          </div>

          <p className="mt-5 text-3xl font-semibold tabular-nums">
            {loading ? (
              <LoaderCircle
                size={24}
                className="animate-spin"
              />
            ) : (
              summary.newToday
            )}
          </p>
        </div>
      </section>

      <section>
        <p className="text-sm font-semibold">{t("Counter tools")}</p>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {actions.map((action) => {
            const Icon = action.icon;

            return (
              <Link
                key={action.href}
                href={action.href}
                prefetch={action.desktopOnly ? false : undefined}
                className={`group ${action.desktopOnly ? "hidden lg:flex" : "flex"} min-h-36 items-center justify-between rounded-[22px] border p-5 transition pointer-fine:motion-safe:hover:-translate-y-0.5`}
                style={{
                  borderColor: action.primary
                    ? theme.accent
                    : theme.border,
                  backgroundColor: action.primary
                    ? theme.accent
                    : theme.surface,
                  color: action.primary
                    ? theme.buttonText
                    : theme.textPrimary,
                }}
              >
                <div>
                  <Icon
                    size={21}
                    style={{
                      color: action.primary
                        ? theme.buttonText
                        : theme.accent,
                    }}
                  />

                  <p className="mt-5 text-sm font-semibold">
                    {action.label}
                  </p>

                  <p
                    className="mt-1 max-w-[220px] text-xs leading-5"
                    style={{
                      color: action.primary
                        ? theme.buttonText
                        : theme.textMuted,
                      opacity: action.primary ? 0.72 : 1,
                    }}
                  >
                    {action.helper}
                  </p>
                </div>

                <ArrowRight
                  size={17}
                  className="transition pointer-fine:motion-safe:group-hover:translate-x-1"
                />
              </Link>
            );
          })}
        </div>
      </section>

      {birthdays}
      <StoreJoinQRCodes key={cafe.id} />
    </div>
  );
}
