import { walidStripPath } from "@/lib/business/walid-saad";
import type { BusinessType, LoyaltyMode } from "@prisma/client";
import { Pill } from "lucide-react";
import { Check, Coffee, Layers, Scissors, Store } from "lucide-react";
import Image from "next/image";

import GourmealWordmark from "@/components/brand/GourmealWordmark";
import KatoMark from "@/components/brand/KatoMark";
import MbVapeLogo from "@/components/brand/MbVapeLogo";
import { fireyNashBrand } from "@/lib/business/points";
import { businessCardBackground } from "@/lib/business/card-artwork";
import { isMbVape, MB_VAPE_ARTWORK_PATH, MB_VAPE_WALNUT } from "@/lib/business/mb-vape";
import { demoCafeStampSlots, getDemoCafeCard, type DemoCafeCard } from "@/lib/business/demo-cafe-cards";
import { GOURMEAL, gourmealStripPath, isGourmeal } from "@/lib/business/gourmeal";

export const cardFrame = "w-full overflow-hidden rounded-[26px] border shadow-[0_22px_56px_rgba(40,27,21,.16)]";

type Brand = { name: string; slug: string; businessType: BusinessType; loyaltyMode?: LoyaltyMode };
const stampIcons = { CAFE: Coffee, BARBERSHOP: Scissors, VAPE: Layers, OTHER: Store, RESTAURANT: Store, WOMENS_SALON: Scissors, PILATES: Store, PHARMACY: Pill };

export function CardBrandHeader({ business, progress, balance, logoUrl, onLogoError, inheritColors = false }: {
  business: Brand;
  balance?: { value: string; label: string };
  progress?: { target: number; stamps: number; label: string };
  logoUrl?: string | null;
  onLogoError?: () => void;
  inheritColors?: boolean;
}) {
  const mbVape = isMbVape(business);
  const gourmealCard = Boolean(progress && isGourmeal(business));
  const loretto = business.businessType === "CAFE" && /loretto/i.test(business.slug + business.name);
  const identity = (business.slug + business.name).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const namedCafe = (name: string) => business.businessType === "CAFE" && identity.includes(name);

  const demoBrand = progress ? getDemoCafeCard(business) : null;
  if (demoBrand && progress) {
    return (
      <header className="flex min-h-24 items-center justify-between gap-3 px-4 py-4 min-[380px]:px-6">
        {demoBrand.id === "kato" ? (
          <div className="flex min-w-0 items-center gap-2.5" dir="ltr">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: demoBrand.background, color: demoBrand.ink }}>
              <KatoMark size={27} />
            </span>
            <span className="text-[clamp(1.5rem,8vw,2.1rem)] font-semibold leading-none tracking-[.12em]">{demoBrand.name}</span>
          </div>
        ) : (
          <span aria-label="Loretto" className="min-w-0 whitespace-nowrap font-serif text-[clamp(1.4rem,7vw,2rem)] font-bold leading-none tracking-[.1em]" dir="ltr">
            LO<span aria-hidden="true" className="inline-block -scale-x-100">R</span>ETTO
          </span>
        )}
        <div className="shrink-0 text-end">
          <p className="text-[0.65rem] font-semibold uppercase tracking-[.11em]">{progress.label}</p>
          <p className="mt-1 text-[1.85rem] font-semibold leading-none tracking-tight tabular-nums" aria-live="polite" dir="ltr">
            {progress.stamps}<span className="mx-0.5 opacity-60">/</span>{progress.target}
          </p>
        </div>
      </header>
    );
  }
  const hasBalance = Boolean(progress || balance);
  return (
    <header className={hasBalance
      ? "flex min-h-24 items-center justify-between gap-3 px-4 py-3.5 min-[380px]:px-5"
      : "grid min-h-20 place-items-center px-4 py-3 text-center"}
      style={gourmealCard ? { backgroundColor: GOURMEAL.green, color: GOURMEAL.stone } : loretto ? { backgroundColor: "#E9E4D8", color: "#2E2E2E", borderBottom: "1px solid rgba(82,79,71,.25)" } : !inheritColors && business.businessType === "VAPE" ? { backgroundColor: "#fff", color: "#432B1D" } : undefined}>
      <div className={hasBalance ? "min-w-0 flex-1" : "grid min-w-0 max-w-full place-items-center"}>
        {gourmealCard ? (
          <GourmealWordmark name={business.name} className="block h-auto w-44 max-w-full sm:w-48" />
        ) : mbVape ? (
          <MbVapeLogo className={progress
            ? "h-auto w-[clamp(8.75rem,43vw,11.75rem)] max-w-full"
            : "h-16 w-auto max-w-full"} />
        ) : logoUrl ? (
          // Logos can come from an existing business's external image host.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt={business.name} width={160} height={64} onError={onLogoError}
            className="h-auto max-h-16 w-auto max-w-full rounded-md object-contain object-left" />
        ) : namedCafe("loretto") ? (
          <span className="block font-serif text-[clamp(1.55rem,7vw,2rem)] font-bold leading-none tracking-[.11em]" aria-label="Loretto">
            LO<span aria-hidden="true" className="inline-block -scale-x-100">R</span>ETTO
          </span>
        ) : namedCafe("keka") ? (
          <span aria-label={business.name} className="text-4xl leading-none" lang="ar">كيكة</span>
        ) : (
          <span className="flex items-center gap-2 break-words text-xl font-semibold leading-tight [overflow-wrap:anywhere]">
            {namedCafe("kato") && <KatoMark size={32} className="shrink-0" />}
            {business.name}
          </span>
        )}
      </div>
      {balance && <div className="shrink-0 text-end">
        <p className="text-xs font-semibold">{balance.label}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums" aria-live="polite" dir="ltr">{balance.value}</p>
      </div>}
      {progress && (
        <div className="shrink-0 text-end" style={gourmealCard && progress.stamps >= progress.target ? { color: GOURMEAL.butter } : undefined}>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.10em]">
            {progress.label}
          </p>
          <p className="mt-1 text-[1.7rem] font-semibold leading-none tabular-nums min-[380px]:text-3xl" aria-live="polite" dir="ltr">
            {progress.stamps}<span className="mx-0.5 opacity-50">/</span>{progress.target}
          </p>
        </div>
      )}
    </header>
  );
}

export function CardStampStrip({ business, target, stamps, accent, ink, background, newStampIndex }: {
  business: Brand;
  target: number;
  stamps: number;
  accent: string;
  ink: string;
  background: string;
  newStampIndex?: number | null;
}) {
  if (business.slug === "walid-saad") {
    return <Image src={walidStripPath(Math.min(stamps, target, 99), Math.min(target, 99))} alt="" width={1125} height={369} unoptimized className="block h-auto w-full" />;
  }
  if (business.slug === fireyNashBrand.slug) {
    const count = Math.min(target, 12);
    const filled = Math.floor(stamps / Math.max(1, target) * count);
    return <div aria-hidden="true" className="flex min-h-20 flex-wrap items-center justify-center gap-3 px-4 py-4" style={{ backgroundColor: background }}>
      {Array.from({ length: count }, (_, index) => <Image key={index} src={fireyNashBrand.flame} alt="" width={16} height={28}
        className={index === newStampIndex ? "motion-safe:animate-pulse" : undefined} style={{ opacity: index < filled ? 1 : .22 }} />)}
    </div>;
  }
  if (isGourmeal(business)) {
    const count = Math.min(target, 99);
    return <Image src={gourmealStripPath(Math.min(stamps, count), count)} alt=""
      width={1125} height={369} unoptimized loading="eager"
      className="block aspect-[375/123] h-auto w-full" style={{ backgroundColor: GOURMEAL.green }} />;
  }
  const demoBrand = getDemoCafeCard(business);
  if (demoBrand) return <DemoCafeStampStrip brand={demoBrand} target={target} stamps={stamps} newStampIndex={newStampIndex} />;
  if (business.businessType === "VAPE") {
    const count = Math.min(target, 99);
    return <Image
      src={`${MB_VAPE_ARTWORK_PATH}?asset=strip&stamps=${Math.min(stamps, count)}&target=${count}`}
      alt="" width={1125} height={432} unoptimized loading="eager"
      className="block aspect-[375/144] h-auto w-full" style={{ backgroundColor: MB_VAPE_WALNUT }} />;
  }

  if (business.businessType === "PHARMACY") {
    return <div className="relative flex flex-wrap justify-center gap-2 px-4 py-6 shadow-inner" aria-hidden="true"
      style={{ background: "radial-gradient(ellipse at 18% 0%, #90415e 0%, transparent 65%), linear-gradient(125deg,#651e35,#461326)", color: "#F5D59B" }}>
      {Array.from({ length: target }, (_, index) => <span key={index}
        className={`grid h-8 w-[3.1rem] place-items-center rounded-full border shadow-sm ${index === newStampIndex ? "motion-safe:animate-pulse" : ""}`}
        style={index < stamps ? { background: "linear-gradient(145deg,#fff1c8,#dfae67)", color: "#58182e" } : { opacity: .65 }}>
        <Pill size={15} />
      </span>)}
    </div>;
  }

  const Icon = stampIcons[business.businessType] ?? Store;
  const slots = Math.min(target, 12);
  const filled = target > slots ? Math.floor(stamps * slots / target) : stamps;
  return (
    <div aria-hidden="true" className="flex min-h-[110px] flex-wrap items-center justify-center gap-2 bg-cover px-4 py-5"
      style={{ backgroundColor: background, color: ink, backgroundImage: businessCardBackground(business.businessType, accent) }}>
      {Array.from({ length: slots }, (_, index) => (
        <span key={index} className={`grid size-8 place-items-center rounded-xl border sm:size-9 ${index === newStampIndex && target <= slots ? "motion-safe:animate-pulse" : ""}`}
          style={index < filled ? { backgroundColor: ink, borderColor: ink, color: background } : { borderColor: "currentColor", opacity: 0.68 }}>
          {index < filled && business.businessType !== "BARBERSHOP" ? <Check size={16} /> : <Icon size={16} />}
        </span>
      ))}
    </div>
  );
}

function DemoCafeStampStrip({ brand, target, stamps, newStampIndex }: {
  brand: DemoCafeCard; target: number; stamps: number; newStampIndex?: number | null;
}) {
  const { count, columns, filled } = demoCafeStampSlots(stamps, target);
  return (
    <div className="px-4 min-[380px]:px-5" aria-hidden="true">
      <div
        className="relative isolate grid min-h-[106px] place-items-center overflow-hidden rounded-[18px] px-3 py-4 shadow-[inset_0_1px_1px_#ffffff20] min-[380px]:px-5"
        style={{
          background: `repeating-radial-gradient(circle at 100% 122%, transparent 0 19px, ${brand.stamp}18 20px, transparent 21px 29px), linear-gradient(135deg, ${brand.panel}, ${brand.panelEnd})`,
        }}
      >
        <div className="pointer-events-none absolute inset-[6px] -z-10 rounded-[13px] border" style={{ borderColor: `${brand.stamp}28` }} />
        <div className="flex w-full flex-wrap justify-center gap-1.5 min-[380px]:gap-2" dir="ltr"
          style={{ maxWidth: `calc(${columns} * 2.5rem + ${columns - 1} * .5rem)` }}>
          {Array.from({ length: count }, (_, index) => {
            const active = index < filled;
            return (
              <span key={index}
                className={`grid aspect-square max-w-10 place-items-center rounded-full border ${index === newStampIndex && target <= 12 ? "motion-safe:animate-pulse" : ""}`}
                style={{
                  width: `calc((100% - ${columns - 1} * .5rem) / ${columns})`,
                  backgroundColor: active ? brand.stamp : `${brand.stamp}0D`,
                  borderColor: active ? brand.stamp : `${brand.stamp}75`,
                  color: brand.panelEnd,
                }}>
                {active ? (
                  <svg viewBox="0 0 500 500" className="size-3/4" aria-hidden="true">
                    <path d={brand.mark} fill="currentColor" fillRule="evenodd" />
                  </svg>
                ) : <span className="size-[3px] rounded-full" style={{ backgroundColor: `${brand.stamp}99` }} />}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
