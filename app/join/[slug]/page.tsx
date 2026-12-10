import { LOURAN_NAME, LOURAN_CREST_PATH, LOURAN_SURFACE } from "@/lib/business/black-gold";
import { pharmacyProcessingEnabled } from "@/lib/pharmacy/config";
import { getRewardName } from "@/lib/business/terminology";
import { CardBrandHeader, cardFrame } from "@/components/loyalty/CardBrand";
import GourmealWordmark from "@/components/brand/GourmealWordmark";
import { dashboardPaletteSelect, getBaseDashboardPalette, getDashboardPalette } from "@/lib/business/dashboard-palette";
import { isGourmeal } from "@/lib/business/gourmeal";
import { dashboardThemeVariables } from "@/lib/cafe-theme";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { getJoinTheme } from "./join-theme";
import JoinForm from "./join-form";

type JoinPageProps = {
  searchParams: Promise<{ location?: string | string[] }>;
  params: Promise<{
    slug: string;
  }>;
};

function getCardCookieName(cafeSlug: string) {
  return `beloyal_card_${cafeSlug}`;
}

export default async function JoinPage({
  params,
  searchParams,
}: JoinPageProps) {
  const [{ slug }, { location }] = await Promise.all([params, searchParams]);
  const locationId = typeof location === "string" && /^[a-z0-9]{1,40}$/.test(location) ? location : undefined;

  const cafe = await prisma.cafe.findUnique({
    where: {
      slug,
    },
    select: {
      id: true,
      name: true,
      slug: true,
      businessType: true,
      loyaltyMode: true,
      restaurantCategory: true,
      theme: true,
      logoUrl: true,
      primaryColor: true,
      secondaryColor: true,
      backgroundColor: true,
      ...dashboardPaletteSelect,
      rewardTarget: true,
      rewardName: true,
      isActive: true,
    },
  });

  if (!cafe || !cafe.isActive) {
    notFound();
  }

  const branch = locationId ? await prisma.cafeLocation.findFirst({
    where: { cafeId: cafe.id, id: locationId, archivedAt: null }, select: { name: true },
  }) : null;
  if (location !== undefined && !branch) notFound();

  const blackGold = cafe.theme === "BLACK_GOLD";
  const louran = blackGold && cafe.slug === "mr-louran";
  const gourmeal = isGourmeal(cafe);
  const palette = gourmeal ? getDashboardPalette(cafe) : getBaseDashboardPalette(cafe);
  const businessTheme = getJoinTheme({ ...cafe, ...palette });

  /*
   * Check whether this device already has a remembered
   * loyalty card for this specific café.
   */
  const cookieStore = await cookies();

  const savedToken = cookieStore.get(
    getCardCookieName(cafe.slug)
  )?.value;

  if (savedToken) {
    /*
     * Never trust the cookie blindly.
     *
     * Verify that:
     * 1. The customer still exists.
     * 2. The token is valid.
     * 3. The customer belongs to this café.
     */
    const rememberedCustomer =
      await prisma.customer.findFirst({
        where: {
          publicToken: savedToken,
          cafeId: cafe.id,
        },
        select: {
          publicToken: true,
        },
      });

    if (rememberedCustomer) {
      redirect(
        `/card/${rememberedCustomer.publicToken}`
      );
    }
  }

  return (
    <main data-loyalty-join className="min-h-dvh px-3 py-4 min-[380px]:px-4 sm:px-6 sm:py-10"
      style={{ ...dashboardThemeVariables(businessTheme), background: louran ? "#000000" : blackGold ? "radial-gradient(ellipse at top, #231908, #000 55%)" : businessTheme.pageBackground, accentColor: businessTheme.accent }}>
      <div className={louran ? "mx-auto max-w-lg font-sans" : "mx-auto max-w-md"}>
        <section className={cardFrame} style={{
          borderColor: businessTheme.border,
          background: louran ? LOURAN_SURFACE : businessTheme.shellBackground,
          color: businessTheme.textPrimary,
        }}>
          {louran ? (
            <header className="relative flex items-center gap-5 px-5 py-6 sm:gap-7 sm:px-8 sm:py-8" style={{ background: LOURAN_SURFACE }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={LOURAN_CREST_PATH} alt="" width={96} height={96} className="size-[4.5rem] shrink-0 object-contain sm:size-24" />
              <div className="min-w-0 border-s border-[#FFD700] ps-4 sm:ps-6">
                <h1 className="font-serif text-[clamp(1.4rem,6.5vw,2.15rem)] leading-none text-[#FFD700]">{LOURAN_NAME}</h1>
                {branch && <p className="mt-2 text-xs font-medium tracking-widest text-[#FFD700]">{branch.name}</p>}
              </div>
            </header>
          ) : gourmeal ? (
            <header className="grid aspect-[2.6] w-full place-items-center border-b-8"
              style={{ backgroundColor: businessTheme.primary, borderColor: businessTheme.accentSoft, color: businessTheme.buttonText }}>
              <GourmealWordmark name={cafe.name} className="block h-auto w-[78%] max-w-[275px]" />
            </header>
          ) : (
            blackGold && cafe.logoUrl ? (
              <header className="grid justify-items-center gap-3 px-5 py-5 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cafe.logoUrl} alt={cafe.name} width={116} height={139} className="h-auto max-h-36 w-auto object-contain" />
                {branch && <p className="font-serif text-base tracking-wider" style={{ color: businessTheme.accent }}>{branch.name}</p>}
              </header>
            ) : <CardBrandHeader business={cafe} logoUrl={cafe.logoUrl} inheritColors />
          )}
          <div className={`px-4 pb-6 pt-5 min-[380px]:px-5 sm:px-6 ${gourmeal ? "" : "border-t"}`}
            style={{ borderColor: businessTheme.border }}>
            <JoinForm
              cafeSlug={cafe.slug}
              locationId={locationId}
              cafeName={louran ? LOURAN_NAME : cafe.name}
              businessType={cafe.businessType}
              medicationConsentRequired={cafe.businessType === "PHARMACY" && pharmacyProcessingEnabled(cafe.slug)}
              pointsMode={cafe.loyaltyMode === "POINTS"}
              restaurantCategory={cafe.restaurantCategory ?? undefined}
              theme={businessTheme}
              rewardTarget={cafe.rewardTarget}
              rewardName={getRewardName(cafe)}
            />
          </div>
        </section>
      </div>
    </main>
  );
}
