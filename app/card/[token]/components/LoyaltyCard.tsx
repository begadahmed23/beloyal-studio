"use client";
import PointHeader from "@/components/brand/PointHeader";
import { currency } from "@/lib/business/jordan";
import { CutLogo, CutRewards, CutMember } from "@/components/loyalty/CutShave";
import { milestoneStrip, validMilestone } from "@/lib/business/milestone";
import { isJo, joStrip } from "@/lib/business/jo";
import { isBebo, beboStrip } from "@/lib/business/bebo";
import {ClubCard} from "@/components/hybrid/Card";
import { LOURAN_NAME, LOURAN_CREST_PATH, LOURAN_SURFACE, louranStripPath } from "@/lib/business/black-gold";
import LanguageToggle, { useBeLoyalLanguage } from "@/components/language/LanguageToggle";

import type { BusinessType, LoyaltyMode } from "@prisma/client";
import Image from "next/image";
import FireyCardFace from "@/components/loyalty/FireyCardFace";
import { getDemoCafeCard } from "@/lib/business/demo-cafe-cards";
import { fireyNashBrand } from "@/lib/business/points";
import { useRef, useState } from "react";
import { LockKeyhole, ChevronRight, X, ArrowUpRight, ChevronDown, Flame, Gift, MapPin, QrCode, RefreshCw } from "lucide-react";
import { CardBrandHeader, CardStampStrip, cardFrame } from "@/components/loyalty/CardBrand";
import { MB_VAPE_IVORY, MB_VAPE_WALNUT } from "@/lib/business/mb-vape";
import AppleWalletButton from "./AppleWalletButton";
import BirthdayCustomerDisplay from "./BirthdayCustomerDisplay";
import GoogleWalletButton from "./GoogleWalletButton";

export type Cafe = {
  id: string;
  name: string;
  slug: string;
  businessType: BusinessType;
  loyaltyMode?: LoyaltyMode;
  logoUrl: string | null;
  theme: string;
  primaryColor: string | null;
  secondaryColor: string | null;
  backgroundColor: string | null;
  milestoneAt?: number | null; milestoneReward?: string | null; milestoneLabel?: string | null; rewardTarget: number;
  rewardName: string;
  rewardDescription: string | null;
  eligiblePurchaseDescription: string | null;
  minimumPurchaseAmount?: string | null;
  feedbackEnabled: boolean;
  feedbackRewardEnabled: boolean;
  googleReviewUrl: string | null;
  timezone: string;
  birthdayRewardsEnabled: boolean;
  birthdayRewardName: string | null;
  birthdayRewardDescription: string | null;
  birthdayPurchaseRequirement: string | null;
  birthdayValidityDays: number;
  birthdayReminderDaysBefore: number;
  birthdayFriendDiscountEnabled: boolean;
  birthdayOneFriendDiscount: number;
  birthdayGroupDiscount: number;
};

export type Customer = {
  hybrid?:{standardReferralStamps?:boolean,now:number,code:string,r:import("@/lib/hybrid/rules").Rules,m:import("@/lib/hybrid/engine").Member};
  id: string;
  memberNumber: string;
  publicToken: string;
  name: string;
  birthday: string;
  milestoneUsed?: boolean; stamps: number;
  pointsBalance?: string;
  rewards?: { id: string; name: string; description: string | null; conditions: string | null; photoUrl: string | null;
    cost: string; unavailable?: boolean; remaining: string; locations: { location: { name: string } }[] }[];
  feedbackRewardedAt: string | null;
  rewardEarnedAt: string | null;
  birthdayRewardRedeemedAt: string | null;
  birthdayRewardYear: number;
  createdAt: string;
  updatedAt: string;
  cafe: Cafe;
};

export type LoyaltyCardProps = {
  walletEnabled?: boolean;
  googleEnabled?: boolean;
  customer: Customer;
  refreshing: boolean;
  newStampIndex: number | null;
  birthdayText: string;
  daysUntilBirthday: number;
  lastUpdated: string;
  memberSince: string;
  rewardTarget: number;
  visibleStamps: number;
  rewardReady: boolean;
  primaryColor: string;
  cardBackground: string;
  cardIsLight: boolean;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  cardBorder: string;
  surfaceColor: string;
  surfaceRaised: string;
  primarySoft: string;
  primaryBorder: string;
  logoUrl: string | null;
  showLogo: boolean;
  onRefresh: () => void;
  onLogoError: (logoUrl: string) => void;
  onShowQrCode: () => void;
  onRedeemReward: (reward: { id: string; name: string }) => void;
};

function SalonInvite({ memberNumber, arabic }: { memberNumber: string; arabic: boolean }) {
  const [notice, setNotice] = useState("");
  const [manual, setManual] = useState("");
  const code = memberNumber.replace(/^BL-/, "");
  const copy = (en: string, ar: string) => arabic ? ar : en;
  async function copyInvite(link: boolean) {
    const value = link ? new URL("/join/rony-el-soury?ref=" + encodeURIComponent(code), window.location.origin).href : code;
    try {
      await navigator.clipboard.writeText(value);
      setManual("");
      setNotice(link ? copy("Link copied", "تم نسخ الرابط") : copy("Code copied", "تم نسخ الكود"));
    } catch {
      setManual(value);
      setNotice(copy("Tap to select, then copy.", "اضغطي لتحديد النص، وبعدها اختاري نسخ."));
    }
  }
  return <section translate="no" className="mt-3 space-y-2 rounded-2xl border border-[#dfc0a0] bg-[#fff8f1] p-4 text-start text-[#522938]">
    <h3 className="font-semibold">{copy("Invite a friend and earn 200 points", "اعزمي صاحبتك واكسبي ٢٠٠ نقطة")}</h3>
    <p className="text-sm leading-6">{copy("Share your link or code before she signs up. You earn the points once, after her first purchase.",
      "ابعتي لها الرابط أو الكود قبل ما تسجّل. هتكسبي النقاط مرة واحدة بعد أول عملية شراء ليها.")}</p>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <bdi dir="ltr" className="select-all font-mono text-lg font-bold tracking-widest">{code}</bdi>
      <button type="button" onClick={() => copyInvite(false)} className="min-h-11 rounded-xl border border-[#be9480] px-4 text-sm font-semibold">{copy("Copy code", "نسخ الكود")}</button>
    </div>
    <button type="button" onClick={() => copyInvite(true)} className="min-h-11 w-full rounded-xl bg-[#853c53] px-3 text-sm font-semibold text-white">{copy("Copy invite link", "نسخ رابط الدعوة")}</button>
    {manual && <input readOnly dir="ltr" aria-label={copy("Invitation", "الدعوة")} className="w-full rounded-lg border p-2" value={manual} onFocus={e => e.target.select()} />}
    {notice && <p role="status" className="text-center text-sm">{notice}</p>}
  </section>;
}

function MemberRewards({customer,arabic,point}:{customer:Customer; arabic:boolean; point:boolean}) {
  const modal = useRef<HTMLDialogElement>(null);
  const rewards = customer.rewards ?? [];
  const count = rewards.filter(r=>!r.unavailable && r.remaining==="0").length;
  const copy = (en:string, ar:string)=>arabic ? ar : en;
  const unit = copy("points","نقطة");
  return <>
    <button data-point-rewards={point || undefined} id="rewards" type="button" aria-haspopup="dialog" onClick={()=>modal.current?.showModal()}
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-[#c89b65] bg-[#522938] px-4 py-3 text-start text-[#fffcf7]">
      <Gift className="text-[#ffda9f]" size={21}/>
      <span className="min-w-0 flex-1 font-semibold">{copy("Your rewards","مكافآتك")}
        {rewards[0] && <span className="mt-1 block wrap-anywhere text-xs font-normal text-[#ffedd2]"><bdi>{rewards[0].name}</bdi> · {rewards[0].cost} {unit}</span>}
      </span>
      <span className="text-sm text-[#ffda9f]">{count ? copy(count+" available",count+" متاحة") : copy("View all","عرض الكل")}</span>
      <ChevronRight size={17} className="rtl:rotate-180"/>
    </button>
    {!point && <SalonInvite memberNumber={customer.memberNumber} arabic={arabic} />}
    <a data-point-directions={point || undefined} href={point?"https://maps.app.goo.gl/sbEDAPKngALcuAY97":"https://maps.app.goo.gl/arCTdXuV8PtP3VgL6"} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-[#73374b]"><MapPin size={16}/>{point ? copy("Directions to POINT","الاتجاهات إلى POINT") : copy("Directions · Zezinia","الاتجاهات · زيزينيا")}</a>
    <dialog data-point-rewards={point || undefined} ref={modal} aria-label={copy("Your rewards","مكافآتك")} className="m-auto max-h-[85dvh] w-[min(92vw,430px)] overflow-y-auto rounded-3xl border border-[#c89b65] bg-[#fffcf7] p-0 text-[#38242b] backdrop:bg-[#32142099] backdrop:backdrop-blur-sm">
      <header className="sticky top-0 flex items-center justify-between border-b-2 border-[#c89b65] bg-[#522938] p-5 text-[#fffcf7]">
        <div><h2 className="font-serif text-2xl">{copy("Your rewards","مكافآتك")}</h2>
          <p className="mt-1 text-sm text-[#ffda9f]">{customer.pointsBalance ?? "0"} {unit}</p></div>
        <button className="grid size-11 place-items-center rounded-full border border-white/40" type="button" aria-label={copy("Close","إغلاق")} onClick={()=>modal.current?.close()}><X size={20}/></button>
      </header>
      <div className="space-y-3 p-4">
        <p className="text-sm leading-relaxed">{point ? copy("Show your membership QR at checkout and choose a reward.","ورّي الكاشير كود العضوية واختار مكافأتك.") : copy("Show your membership QR at reception and tell us which reward you’d like.","ورّي كود العضوية للاستقبال وقولي لهم عايزة تستبدلي أنهي مكافأة.")}</p>
        {!rewards.length && <p>{copy("No rewards available yet.","لسه مفيش مكافآت.")}</p>}
        {rewards.map(r=>{
          const ready = !r.unavailable && r.remaining==="0";
          return <article key={r.id} className="rounded-2xl border border-[#dec6a7] bg-white p-4">
            <div className="flex items-center gap-3">
              {ready ? <Gift size={19} className="shrink-0 text-[#853c53]"/> : <LockKeyhole size={17} className="shrink-0"/>}
              <h3 dir="auto" className="min-w-0 flex-1 wrap-anywhere font-semibold">{r.name}</h3>
              <span className="text-sm font-semibold text-[#853c53]">{r.cost} {unit}</span>
            </div>
            {r.description && <p dir="auto" className="mt-2 wrap-anywhere text-sm">{r.description}</p>}
            <p className="mt-3 rounded-xl bg-[#f8ede7] px-3 py-2 text-sm font-medium text-[#63293e]">{r.unavailable ? copy("Unavailable","غير متاحة") : ready ? copy("Available at reception","متاحة عند الاستقبال") : copy(r.remaining+" more points to unlock","فاضل "+r.remaining+" نقطة")}</p>
            {r.conditions && <details className="mt-2 text-sm"><summary className="cursor-pointer">{copy("Conditions","الشروط")}</summary><p className="wrap-anywhere" dir="auto">{r.conditions}</p></details>}
          </article>
        })}
      </div>
    </dialog>
  </>;
}

export default function LoyaltyCard(props: LoyaltyCardProps) {
  const { t, lang, dir } = useBeLoyalLanguage();
  const {
    customer, rewardTarget, visibleStamps, rewardReady, refreshing, onRefresh,
    walletEnabled, googleEnabled, onShowQrCode,
    cardBackground, cardBorder, cardIsLight, textPrimary, textSecondary, textMuted,
  } = props;
  const { cafe } = customer;
  if (customer.hybrid) {
    const wallets = (
      <div className="club-wallets">
        <AppleWalletButton token={customer.publicToken} enabled={Boolean(walletEnabled)} />
        <GoogleWalletButton token={customer.publicToken} enabled={Boolean(googleEnabled)} />
      </div>
    );
    return <div className="mx-auto w-full max-w-md">
      <ClubCard wallets={wallets} zone={cafe.timezone} {...customer.hybrid} name={customer.name}
        token={customer.publicToken} referralCode={customer.memberNumber.replace(/^BL-/, "")} />
    </div>;
  }
  const demoBrand = getDemoCafeCard(cafe);
  const mbVape = cafe.businessType === "VAPE";
  const minimumPurchase = Number(cafe.minimumPurchaseAmount);
  const points = cafe.loyaltyMode === "POINTS";
  const copy = (en: string, ar: string) => lang === "ar" ? ar : en;
  const firey = cafe.slug === fireyNashBrand.slug;
  const louran = cafe.slug === "mr-louran" && cafe.theme === "BLACK_GOLD" && !points;
  const jo = isJo(cafe);
  const flameCard = firey && points;
  const unit = firey ? copy("flames", "لهب") : copy("points", "نقطة");
  const hasMilestone = !points && validMilestone(cafe,rewardTarget);
  const phone=cafe.slug==="luxurious-phone";
  const cut=(phone || cafe.slug==="cut-n-shave") && !points;
  const defaultRule = cafe.businessType === "BARBERSHOP" ? "One visit per eligible service." : "One stamp per eligible purchase.";

  return (
    <div data-card-reveal className="mx-auto w-full max-w-md" lang={lang} dir={dir}>
      <div className="mb-3 flex justify-end"><LanguageToggle /></div>
      <article
        aria-label={`${cafe.name} loyalty card`}
        className={cardFrame}
        style={{
          backgroundColor: cut?"#050505":cardBackground,
          borderColor: cut?"#93713e":cardBorder,
          color: textPrimary,
          colorScheme: cardIsLight ? "light" : "dark",
          fontFamily: jo || isBebo(cafe) || demoBrand || louran || points ? "system-ui, sans-serif" : undefined,
        }}
      >
        {cafe.slug==="point" ? <PointHeader balance={String(customer.pointsBalance ?? "0")} label={copy("Points balance","رصيد النقاط")}/> : cafe.slug === "rony-el-soury" ? <header className="bg-[#fffcf7] text-[#522938]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brands/rony-el-soury/hero.png" alt={cafe.name} width={1125} height={369} className="block w-full"/>
          <div className="flex items-center justify-between border-b border-[#cfaa79] px-6 py-3">
            <span className="text-sm font-semibold">{copy("Points balance","رصيد النقاط")}</span>
            <strong className="font-serif text-3xl tabular-nums">{customer.pointsBalance ?? "0"}</strong>
          </div>
        </header> : cut ? <header dir="ltr" className="mx-5 flex items-center justify-between border-b border-[#644f2e] py-3">
          <CutLogo compact phone={phone}/>
          <div className="text-right text-[#eacc8a]">
            <p className="text-[10px] font-semibold tracking-[.19em]">LOYALTY PASS</p>
            <div className="mt-2 font-serif text-3xl tabular-nums text-[#fff6e1]">{visibleStamps} <span className="text-xl text-[#d3b47d]">/ {rewardTarget}</span></div>
            <p className="text-[10px] uppercase tracking-[.18em]">{rewardReady?copy("Reward ready","المكافأة جاهزة"):copy("Visits","زيارات")}</p>
          </div>
        </header> : jo || isBebo(cafe) ? (
          <header className="flex items-center justify-between gap-3 border-b border-black/10 bg-white px-5 py-3 text-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={jo ? "/brands/jo/poster.webp" : "/brands/bebo/logo.png"} alt={jo ? "JO Barbershop" : "BEBO Barbershop"} className={jo ? "w-[60%] max-w-56" : "w-[40%] max-w-28"} />
            <p className="text-end text-sm font-semibold uppercase tracking-widest tabular-nums">{points ? (customer.pointsBalance ?? "0")+" "+copy("Points","نقاط") : rewardReady ? t("Reward ready") : visibleStamps+"/"+rewardTarget+" "+t("Visits")}</p>
          </header>
        ) : louran ? (
          <header style={{ background: LOURAN_SURFACE }}>
            <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={LOURAN_CREST_PATH} alt="" width={58} height={58} className="size-12 shrink-0 object-contain sm:size-[3.625rem]" />
                <p className="break-words font-serif text-[clamp(1.15rem,5.5vw,1.65rem)] leading-tight text-[#C9AE7C]">{LOURAN_NAME}</p>
              </div>
              <p className="shrink-0 text-end text-xs font-medium tabular-nums text-[#C9AE7C]">
                {rewardReady ? t("Reward ready") : `${visibleStamps}/${rewardTarget} ${t("Visits")}`}
              </p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {!hasMilestone && <img src={louranStripPath(Math.min(visibleStamps, 99), Math.min(rewardTarget, 99))} alt="" width={900} height={300} className="block h-auto w-full border-y border-[#C9AE7C]" />}
          </header>
        ) : flameCard ? <FireyCardFace balance={customer.pointsBalance ?? "0"} label={copy("Flame balance", "رصيد اللهب")} /> :
          <CardBrandHeader business={cafe} balance={points ? { value: customer.pointsBalance ?? "0", label: firey ? copy("Flames", "اللهب") : copy("Points balance", "رصيد النقاط") } : undefined} progress={points ? undefined : { target: rewardTarget, stamps: visibleStamps, label: t(rewardReady ? "Reward ready" : cafe.businessType === "BARBERSHOP" ? "Visits" : "Stamps") }}
          logoUrl={props.showLogo ? props.logoUrl : null}
          onLogoError={props.logoUrl ? () => props.onLogoError(props.logoUrl!) : undefined} />}
        {hasMilestone && <div className="bg-[#050505] pb-3 text-center text-sm text-[#ffe2a3]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="block h-auto w-full" width={1125} height={369} alt={visibleStamps+"/"+rewardTarget}
            src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(milestoneStrip(visibleStamps,rewardTarget,cafe.milestoneAt!,cafe.milestoneLabel!,!!customer.milestoneUsed,undefined,phone))}/>
          <div className="mx-5"><CutRewards at={cafe.milestoneAt!} reward={cafe.milestoneReward!} final={cafe.rewardName} target={rewardTarget} ready={visibleStamps>=cafe.milestoneAt!} used={customer.milestoneUsed} arabic={lang==="ar"}/></div>
        </div>}
        {!hasMilestone && !points && (jo || isBebo(cafe)) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="block h-auto w-full" alt="" width={1125} height={369} src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent((jo ? joStrip : beboStrip)(visibleStamps,rewardTarget))}/>
        )}
        {!hasMilestone && !points && !jo && !louran && !isBebo(cafe) && <CardStampStrip business={cafe} target={rewardTarget} stamps={visibleStamps} accent={props.primaryColor}
          ink={textPrimary} background={cardBackground} newStampIndex={props.newStampIndex} />}

        <div data-card-body className={points ? "space-y-4 px-5 py-5 sm:px-7 sm:py-6" : demoBrand ? "space-y-3.5 px-4 pt-5 pb-4 min-[380px]:px-5" : "space-y-3 px-4 py-4 min-[380px]:px-5"}>
          {cut ? <CutMember name={customer.name} number={customer.memberNumber} token={customer.publicToken} open={onShowQrCode} arabic={lang==="ar"}/> : <>
          <div className={points || hasMilestone ? "grid gap-3" : "grid grid-cols-2 gap-3"}>
            <div className="min-w-0">
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em]" style={{ color: textMuted }}>{t("Member")}</p>
              <h1 className="mt-1 break-words text-base font-semibold leading-tight"><bdi>{customer.name}</bdi></h1>
            </div>
            {!points && !hasMilestone && <div className="min-w-0 border-s ps-3" style={{ borderColor: cardBorder }}>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em]" style={{ color: textMuted }}>{t("Your reward")}</p>
              <p className="mt-1 break-words text-base font-semibold leading-tight"><bdi>{cafe.rewardName || "Member reward"}</bdi></p>
            </div>}
          </div>

          <button
            type="button"
            onClick={onShowQrCode}
            className={`flex w-full touch-manipulation items-center justify-center gap-2 px-4 text-sm font-semibold transition-opacity hover:opacity-85 ${demoBrand ? "min-h-12 rounded-[14px]" : "min-h-11 rounded-xl"}`}
            style={{
              backgroundColor: flameCard || louran ? props.primaryColor : mbVape ? MB_VAPE_WALNUT : demoBrand && cardIsLight ? demoBrand.panelEnd : textPrimary,
              color: flameCard || louran ? "#171310" : mbVape ? MB_VAPE_IVORY : demoBrand && cardIsLight ? demoBrand.stamp : cardBackground,
            }}
          >
            <QrCode size={18} aria-hidden="true" /> {points ? copy("Show membership QR", "عرض كود العضوية") : t("Show QR Code")}
          </button>

          </>}
          {points && (cafe.slug === "rony-el-soury" || cafe.slug === "point") && <MemberRewards point={cafe.slug==="point"} customer={customer} arabic={lang==="ar"}/>}

          {(walletEnabled || googleEnabled) && (
            <div className="-mx-3 flex flex-wrap items-start justify-center gap-x-2 [&>div]:m-0 [&>div]:w-auto">
              <AppleWalletButton token={customer.publicToken} enabled={Boolean(walletEnabled)} />
              <GoogleWalletButton token={customer.publicToken} enabled={Boolean(googleEnabled)} />
            </div>
          )}

          {props.birthdayText && <BirthdayCustomerDisplay {...props} />}
          {points && cafe.slug !== "rony-el-soury" && cafe.slug !== "point" && !!customer.rewards?.length && (
            <section id="rewards" aria-labelledby="card-rewards" className="scroll-mt-4 space-y-4 border-t pt-5" style={{ borderColor: cardBorder }}>
              <header className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="card-rewards" className="text-2xl font-semibold tracking-tight">{copy("Your rewards", "مكافآتك")}</h2>
                <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold tabular-nums"
                  style={{background: flameCard ? "#38251b" : props.primarySoft, color: flameCard ? "#ffb375" : textPrimary}}>
                  {flameCard ? <Flame size={15} aria-hidden/> : <Gift size={15} aria-hidden/>}
                  {customer.pointsBalance ?? "0"} {unit}
                </span>
              </header>
              {customer.rewards.map(reward => {
                const cost = Number(reward.cost);
                const balance = Math.min(cost, Number(customer.pointsBalance ?? "0"));
                const available = !reward.unavailable && reward.remaining === "0";
                const accent = flameCard ? "#ff994e" : props.primaryColor;
                const muted = flameCard ? "#cec7c1" : textSecondary;
                return <article key={reward.id} className="overflow-hidden rounded-[22px] border"
                  style={{borderColor: flameCard ? available ? "#93512c" : "#403a36" : cardBorder,
                    background: flameCard ? "#201e1d" : props.surfaceColor, color: flameCard ? "#fffaf4" : textPrimary}}>
                  <div className="relative isolate flex min-h-28 flex-col items-start justify-between gap-5 overflow-hidden p-4"
                    style={{background: flameCard ? "radial-gradient(ellipse at 80% 20%,#6c3420,#241d19 80%)" : props.primarySoft}}>
                    {reward.photoUrl ? <>
                      <Image src={reward.photoUrl} alt="" width={700} height={410} unoptimized
                        className="absolute inset-0 -z-20 size-full object-cover object-[center_56%]"/>
                      <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/95 via-black/15 to-black/25"/>
                    </> : <Gift size={110} className="absolute -end-3 -top-1 -z-10 rotate-12 opacity-10" aria-hidden/>}
                    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold"
                      style={{ background: available ? flameCard ? "#ffae70" : "#fff" : "#131313e8", color: available ? "#1a1410" : "#fff" }}>
                      {reward.unavailable ? copy("Unavailable","غير متاحة") : available ? copy("Ready to redeem", "جاهزة للاستبدال") : copy(`${reward.remaining} more ${unit}`, `فاضل ${reward.remaining} ${unit}`)}
                    </span>
                    <div className={reward.photoUrl ? "mt-14 text-white" : ""}>
                      <h3 dir="auto" className="wrap-anywhere text-[1.35rem] font-bold leading-tight tracking-tight">{reward.name}</h3>
                      <p className="mt-1 flex items-center gap-1 text-sm font-semibold tabular-nums" style={{color: flameCard ? "#ffbb85" : undefined}}>
                        {flameCard && <Flame size={15} aria-hidden/>}<bdi>{reward.cost}</bdi> {unit}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3 p-4">
                    {reward.description && <p dir="auto" className="wrap-anywhere text-sm leading-relaxed" style={{color:muted}}>{reward.description}</p>}
                    {!!reward.locations.length && <p className="flex items-start gap-1.5 text-xs leading-5" style={{color:muted}}>
                      <MapPin size={15} className="mt-0.5 shrink-0" aria-hidden/>
                      <span className="min-w-0 wrap-anywhere">{reward.locations.map(item => item.location.name).join(" · ")}</span>
                    </p>}
                    {reward.conditions && <details className="group border-t text-sm" style={{borderColor:flameCard ? "#443c36" : cardBorder}}>
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-medium">
                        {copy("Reward conditions","شروط المكافأة")}<ChevronDown size={16} className="group-open:rotate-180"/>
                      </summary>
                      <p dir="auto" className="whitespace-pre-line wrap-anywhere pb-2 leading-6" style={{color:muted}}>{reward.conditions}</p>
                    </details>}
                    {reward.unavailable ? null : available ? <>
                      <button type="button" onClick={() => props.onRedeemReward(reward)}
                        className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-4 text-start text-sm font-bold active:opacity-80"
                        style={{ backgroundColor: flameCard ? accent : textPrimary, color: flameCard ? "#20140a" : cardBackground }}>
                        {copy("Show reward QR", "عرض كود المكافأة")}<ArrowUpRight size={18} className="rtl:-scale-x-100" aria-hidden/>
                      </button>
                      <p className="text-center text-xs leading-5" style={{color:muted}}>{copy("Open at checkout. The code lasts up to 5 minutes.", "افتح الكود عند الكاشير. صلاحيته لحد ٥ دقايق.")}</p>
                    </> : <div className="space-y-2">
                      <p className="flex justify-between gap-2 text-xs font-medium tabular-nums"><span>{copy("Your progress","رصيدك")}</span><bdi>{balance} / {reward.cost}</bdi></p>
                      <div role="progressbar" aria-label={reward.name} aria-valuemin={0} aria-valuemax={cost} aria-valuenow={balance}
                        className="h-2 overflow-hidden rounded-full" style={{backgroundColor:flameCard ? "#49413c" : props.primarySoft}}>
                        <div className="h-full rounded-full" style={{width:`${balance / cost * 100}%`,backgroundColor:accent}}/>
                      </div>
                    </div>}
                  </div>
                </article>;
              })}
            </section>
          )}
          <div className="flex items-start justify-between gap-2 border-t pt-1" style={{ borderColor: cardBorder }}>
            <details className="group min-w-0 flex-1 text-xs leading-5" style={{ color: textSecondary }}>
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 font-semibold [&::-webkit-details-marker]:hidden">
                {t("Card details")} <ChevronDown size={14} aria-hidden="true" className="group-open:rotate-180" />
              </summary>
              <div className="space-y-2 pb-2">
                {!points && <p>{cafe.eligiblePurchaseDescription || t(defaultRule)}</p>}
                {!points && minimumPurchase > 0 && <p>{t("Minimum purchase")} {currency(cafe.slug)} {minimumPurchase.toLocaleString("en-EG")}</p>}
                {!points && cafe.rewardDescription && <p>{cafe.rewardDescription}</p>}
                <p>{t("Member since")} {props.memberSince}</p>
                <p>{t("Last updated")} {props.lastUpdated}</p>
              </div>
            </details>
            <button
              type="button"
              aria-label={t("Refresh loyalty card")}
              onClick={onRefresh}
              disabled={refreshing}
              className="flex size-10 shrink-0 items-center justify-center rounded-lg transition-opacity hover:opacity-70 disabled:opacity-50"
              style={{ color: textSecondary }}
            >
              <RefreshCw size={16} aria-hidden="true" className={refreshing ? "motion-safe:animate-spin" : undefined} />
            </button>
          </div>
        </div>
      </article>
    </div>
  );
}
