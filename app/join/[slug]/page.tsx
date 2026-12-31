import PointHeader from "@/components/brand/PointHeader";
import {rulesSchema} from "@/lib/hybrid/rules";
import { PHARMACY_COLORS } from "@/lib/pharmacy/branding";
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
import { CutLogo } from "@/components/loyalty/CutShave";
import { isJo } from "@/lib/business/jo";
import { isBebo } from "@/lib/business/bebo";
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
      createdAt: true,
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
      milestoneAt:true, milestoneReward:true, rewardTarget: true,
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

  const rony = cafe.slug === "rony-el-soury";
  const phone = cafe.slug==="luxurious-phone";
  const cut = phone || cafe.slug==="cut-n-shave";
  const blackGold = cut || cafe.theme === "BLACK_GOLD";
  const louran = blackGold && cafe.slug === "mr-louran";
  const alma = cafe.businessType === "PHARMACY" && cafe.slug === "alma-pharmacy";
  const gourmeal = isGourmeal(cafe);
  const palette = gourmeal ? getDashboardPalette(cafe) : getBaseDashboardPalette(cafe);
  const bebo = isBebo(cafe);
  const jo = isJo(cafe);
  const baseTheme = getJoinTheme(cut ? {...cafe, theme:"BLACK_GOLD",hasDashboardPalette:true,primaryColor:"#e9c47e",secondaryColor:"#ffdfa0",backgroundColor:"#050505"} : { ...cafe, ...palette });
  const businessTheme = cafe.slug==="point" ? {...baseTheme,primary:"#f5f5f5",accent:"#e4e4e7",buttonText:"#08090a",textPrimary:"#ffffff",textSecondary:"#dedfe2",textMuted:"#c5c7cb",shellBackground:"#101113",pageBackground:"#070809",border:"#35363a",light:false} : rony ? {...getJoinTheme({...cafe, theme:"ROSE_GOLD", hasDashboardPalette:true, primaryColor:null, secondaryColor:null, backgroundColor:null}), pageBackground:"#f7efe7", shellBackground:"#fffcf7", border:"#c89b65", primary:"#522938", accent:"#853c53", textPrimary:"#38242b", textSecondary:"#59424a", buttonText:"#ffffff"} : cut ? {...baseTheme,shellBackground:"#050505",primary:"#e9c47e",accent:"#e9c47e",buttonText:"#100d08",border:"#826438",light:false} : jo ? {...baseTheme,primary:"#101632",accent:"#101632",buttonText:"#ffffff",textPrimary:"#101632",textSecondary:"#303c56",textMuted:"#45516b",shellBackground:"#ffffff",border:"#d6dee9"} : bebo ? {...baseTheme, primary:"#111111",buttonText:"#ffffff",accent:"#111111",textPrimary:"#101010",textSecondary:"#444444",textMuted:"#555555",shellBackground:"#ffffff",border:"#dedede"} : baseTheme;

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

  // Keep existing custom enrollment pages on their previous flow.
  const guidedJoin = cafe.createdAt >= new Date("2026-12-25T22:00:00Z");
  if(cafe.loyaltyMode==="HYBRID"){
    const r=rulesSchema.parse((await prisma.hybridConfig.findUniqueOrThrow({where:{cafeId:cafe.id}})).rules)
    const {paper,ink,accent}=r.standard
    const theme={...businessTheme,border:accent+"60",accentSoft:accent+"24",primary:ink,secondary:accent,accent:ink,foreground:ink,surface:paper,light:true,background:paper,shellBackground:paper,textMuted:ink,textPrimary:ink,textSecondary:ink,inputBackground:"#ffffff",inputBorder:accent,surfaceRaised:paper,buttonText:paper,accentForeground:paper}
    const oja = r.standard.logo === "/brands/oja/logo.jpg";
    return <main className="club-join" data-loyalty-join style={{...dashboardThemeVariables(theme),background:oja?`radial-gradient(ellipse at 50% 0%,#f2efdb 0%,${paper} 64%)`:paper,color:ink,minHeight:"100dvh",padding:"16px 20px 40px"}}><div style={{maxWidth:oja?500:430,margin:"auto"}}>
    <JoinForm guidedJoin={guidedJoin} hybrid club={{standard:r.standard,gold:r.gold,branch:branch?.name}} cafeSlug={slug} locationId={locationId} cafeName={cafe.name} businessType={cafe.businessType} theme={theme} rewardTarget={r.target} rewardName={r.milestones.find(m => m.enabled && m.stamp === r.target)?.name??"Stamp reward"}/></div></main>
  }
  return (
    <main data-point={cafe.slug==="point" || undefined} data-rony={rony || undefined} data-cut-join={cut || undefined} data-bebo={bebo || jo || undefined} data-jo={jo || undefined} data-loyalty-join className="min-h-dvh px-3 py-4 min-[380px]:px-4 sm:px-6 sm:py-10"
      style={{ ...dashboardThemeVariables(businessTheme), background: jo ? "linear-gradient(160deg,#e7edf3,#cfd9e7)" : bebo ? "#efefed" : louran ? "#000000" : blackGold ? "radial-gradient(ellipse at top, #231908, #000 55%)" : businessTheme.pageBackground, accentColor: businessTheme.accent }}>
      <div className={louran ? "louran-join mx-auto max-w-lg font-sans" : "mx-auto max-w-md"}>
        <section className={cardFrame} style={{
          borderColor: businessTheme.border,
          background: louran ? LOURAN_SURFACE : businessTheme.shellBackground,
          color: businessTheme.textPrimary,
        }}>
          {cafe.slug==="point" ? <PointHeader/> : rony ? <header className="relative bg-[#fffcf7]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brands/rony-el-soury/hero.png" alt={cafe.name} width={1125} height={369} className="block w-full"/>
          </header> : cut ? <header className="pt-10 text-center">
            <CutLogo phone={phone}/>
            <p dir="ltr" className="mt-2 text-[10px] font-semibold tracking-[.3em] text-[#e8c685]">AL YASMEEN ◆ AMMAN</p>
          </header> : jo ? (
            <header className="text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brands/jo/logo.webp" width={720} height={960} alt="" className="mx-auto" />
              <h1 dir="ltr" className="mt-3 text-xl font-black tracking-tight">JO BARBERSHOP</h1>
              {branch && <p className="mt-1 text-sm">{branch.name}</p>}
            </header>
          ) : bebo ? (
            <header className="text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brands/bebo/logo.png" alt="BEBO Barbershop" width={624} height={434} className="mx-auto" />
              {branch && <p className="mt-2 text-sm">{branch.name}</p>}
            </header>
          ) : alma ? (
            <header className="border-b-[3px] px-4 pb-6 pt-4 text-center sm:pb-7 sm:pt-5"
              style={{
                backgroundColor: cafe.primaryColor || PHARMACY_COLORS[0],
                borderColor: cafe.secondaryColor || PHARMACY_COLORS[1],
                color: cafe.backgroundColor || PHARMACY_COLORS[2],
              }}>
              <h1 dir="ltr" aria-label={cafe.name}>
                <span className="block font-serif text-[clamp(3.75rem,18vw,5rem)] leading-none tracking-[-0.045em]">Alma</span>
                <span className="mt-2 block ps-[0.32em] text-xs font-semibold uppercase leading-none tracking-[0.32em]">Pharmacy</span>
              </h1>
              {branch && <p className="mt-3 text-sm" dir="auto">{branch.name}</p>}
            </header>
          ) : louran ? (
            <header className="grid justify-items-center px-4 pt-6 pb-3 text-center sm:pt-9">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={LOURAN_CREST_PATH} alt="" width={96} height={96} className="size-20 object-contain sm:size-24" />
              <h1 dir="ltr" className="mt-3 font-serif text-[clamp(1.9rem,8vw,2.6rem)] leading-none tracking-wide uppercase text-[#e5c68d]">{LOURAN_NAME}</h1>
              <div className="mt-4 flex items-center gap-3 text-[#c9ae7c]" aria-hidden="true">
                <span className="h-px w-14 bg-linear-to-r from-transparent to-current" />
                <span className="size-1.5 rotate-45 bg-current" />
                <span className="h-px w-14 bg-linear-to-l from-transparent to-current" />
              </div>
              {branch && <p dir="auto" className="mt-3 text-xs font-medium tracking-widest text-[#e5d6bb]">{branch.name}</p>}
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
          <div className={`px-4 pb-6 pt-5 min-[380px]:px-5 sm:px-6 ${rony || cut || jo || bebo || gourmeal || alma || louran ? "" : "border-t"}`}
            style={{ borderColor: businessTheme.border }}>
            <JoinForm
              salonBranch={rony ? branch?.name : undefined}
              guidedJoin={guidedJoin || cafe.slug==="point"}
              cafeSlug={cafe.slug}
              locationId={locationId}
              cafeName={louran ? LOURAN_NAME : cafe.name}
              businessType={cafe.businessType}
              medicationConsentRequired={cafe.businessType === "PHARMACY" && pharmacyProcessingEnabled(cafe.slug)}
              pointsMode={cafe.loyaltyMode === "POINTS"}
              restaurantCategory={cafe.restaurantCategory ?? undefined}
              theme={businessTheme}
              rewardTarget={cafe.rewardTarget}
              stampRewards={cafe.milestoneAt && cafe.milestoneReward ? {at:cafe.milestoneAt,reward:cafe.milestoneReward,final:getRewardName(cafe)}:undefined}
              rewardName={cafe.milestoneAt ? [cafe.milestoneAt+" · "+cafe.milestoneReward,(cafe.rewardTarget-1)+" · "+getRewardName(cafe)].join("  /  ") : getRewardName(cafe)}
            />
          </div>
        </section>
      </div>
    </main>
  );
}
