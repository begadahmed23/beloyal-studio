import { displayedRewards, rewardDisplayOrder } from "../business/reward-display";
import { cutHeader, cutStrip } from "./cut-strip";
import { milestoneStrip, validMilestone } from "@/lib/business/milestone";
import { isJo, joStrip } from "@/lib/business/jo";
import { isBebo, beboStrip } from "@/lib/business/bebo";
import { ribbon, ribbonGold, champagnePaper } from "@/lib/hybrid/ribbon";
import { renderWalidStrip } from "@/lib/wallet/walid-artwork";
import { ALMA_CAFE_ID } from "../pharmacy/alma";
import { LOURAN_HEADER_HEIGHT, LOURAN_HEADER_WIDTH, renderLouranCrest, renderLouranHeader, renderLouranStrip } from "./louran-artwork";
import { BLACK_GOLD_THEME, LOURAN_GOLD, LOURAN_INK, scissorsArtwork } from "@/lib/business/black-gold";
import { renderPharmacyWalletIcon, renderPharmacyWalletStrip, renderPharmacyMedicationStrip } from "./pharmacy-artwork";
import { getRewardName } from "../business/terminology";
import type { BusinessType, LoyaltyMode } from "@prisma/client";
import { walletCampaignFieldValue, walletLocations } from "./notification-text";
import type { WalletMessage } from "./messages";
import { pointsChangeMessage, type PointsEvent, walletProgressChangeMessage, type WalletNotificationSettings } from "./notification-text";
import { pharmacyWalletServiceUrl, businessWalletPassType, walletCredential as credential, walletKeyPassphrase, walletUpdatesEnabled, walletAuthToken } from "./config";
export { appleWalletEnabled } from "./config";
import { businessCardArtwork } from "../business/card-artwork";
import { getLoyaltyProgressTarget } from "../business/loyalty-target";
import { getMbVapeBrandColors, isMbVape, walletBusinessName } from "../business/mb-vape";
import { GOURMEAL, isGourmeal } from "../business/gourmeal";
import { renderGourmealIcon, renderGourmealStrip, renderGourmealWordmark } from "./gourmeal-artwork";
import { renderMbVapeAppleStrip, renderMbVapeLogo } from "./mb-vape-artwork";
import { displayWalletReward, getDemoCafeCard } from "../business/demo-cafe-cards";
import { renderDemoCafeIcon, renderDemoCafeStrip } from "./demo-cafe-artwork";
import { fireyNashBrand, walletPointsValue } from "../business/points";
import { renderFireyWalletMark, renderPointsStrip } from "./points-artwork";
import { PKPass } from "passkit-generator";
import sharp from "sharp";
import path from "node:path";

export type WalletMember = {
  id: string;
  publicToken: string;
  memberNumber: string;
  name: string;
  milestoneUsed?: boolean; stamps: number;
  marketingConsentAt?: Date | null;
  pointsTransactions?: { kind: PointsEvent }[];
  pointsBalance?: { toFixed(): string } | string;
  rewardEarnedAt: Date | null;
  updatedAt: Date;
  cafe: { id?: string; name: string; slug: string; logoUrl?: string | null; theme: string; businessType: BusinessType; loyaltyMode?: LoyaltyMode; milestoneAt?: number | null; milestoneReward?: string | null; milestoneLabel?: string | null; rewardTarget: number; rewardName: string; primaryColor: string; secondaryColor?: string; backgroundColor: string; updatedAt: Date };
};

function color(value: string, fallback: string) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function rgb(hex: string) {
  return `rgb(${[1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)).join(", ")})`;
}

async function uploadedLogo(url: string | null | undefined) {
  if (!url) return null;
  try {
    const image = new URL(url);
    // Only fetch uploads from our public blob store. External logo hosts are web-only.
    const store = process.env.BLOB_PUBLIC_STORE_ID?.trim().toLowerCase().replace(/^store_/, "");
    if (!store || image.protocol !== "https:" || image.port ||
        image.hostname !== `${store}.public.blob.vercel-storage.com` || !image.pathname.startsWith("/cafes/")) return null;
    const response = await fetch(image, { redirect: "error", signal: AbortSignal.timeout(1500) });
    if (!response.ok || !response.body) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2_000_000) return null;
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return await sharp(Buffer.concat(chunks), { limitInputPixels: 16_000_000 })
      .resize(120, 96, { fit: "contain", background: "#00000000" }).png().toBuffer();
  } catch {
    return null;
  }
}

export async function createAppleWalletPass(
  member: WalletMember,
  message?: WalletMessage | null,
  notificationSettings?: WalletNotificationSettings,
  passType = businessWalletPassType(member.cafe.slug) ?? process.env.APPLE_WALLET_PASS_TYPE_ID!,
  privatePharmacy?: { serial: string; notice?: string; priorNotice?: boolean; monthlyMedications?: string[]; missingMedications?: string[] },
  replacedAt?: Date | null,
) {
  const site = new URL(process.env.APPLE_WALLET_SITE_URL!);
  if (site.protocol !== "https:" && site.hostname !== "localhost") {
    throw new Error("Wallet site URL must use HTTPS.");
  }
  const cardUrl = new URL(`/card/${encodeURIComponent(member.publicToken)}`, site).href;
  const cafe = getMbVapeBrandColors(member.cafe);
  const { businessType } = cafe;
  const points = cafe.loyaltyMode === "POINTS";
  const firey = cafe.slug === fireyNashBrand.slug;
  const point = cafe.slug === "point";
  const rony = cafe.slug === "rony-el-soury" && points;
  const pointsValue = walletPointsValue(member.pointsBalance, "0");
  const demoBrand = getDemoCafeCard(cafe);
  const rewardName = demoBrand?.id === "loretto" ? displayWalletReward(getRewardName(cafe)) : getRewardName(cafe);
  const mbVape = isMbVape(cafe);
  const gourmeal = isGourmeal(cafe);
  const phone = cafe.slug==="luxurious-phone";
  const displayName = phone ? "LUXURIOUS PHONE EXPRESS®" : cafe.slug==="cut-n-shave" ? "CUT N’ SHAVE" : demoBrand?.id === "kato" ? demoBrand.name : walletBusinessName(cafe);
  const pharmacy = businessType === "PHARMACY";
  const serial = privatePharmacy?.serial ?? member.id;
  const vapeShop = businessType === "VAPE";
  const barber = businessType === "BARBERSHOP";
  const bebo = isBebo(cafe);
  const jo = isJo(cafe);
  const cut = phone || cafe.slug==="cut-n-shave";
  const blackGold = cut || bebo || cafe.theme === BLACK_GOLD_THEME;
  const walid = barber && member.cafe.slug === "walid-saad";
  const louran = cafe.slug === "mr-louran" && cafe.theme === BLACK_GOLD_THEME;
  const hybrid = cafe.loyaltyMode==="HYBRID"?await (await import("@/lib/hybrid/store")).walletData(member.id):null;
  const ojaLogo = hybrid?.logo==="/brands/oja/logo.jpg";
  const champagne = ojaLogo && hybrid?.gold && hybrid.paper.toUpperCase()==="#EBD5A5" && hybrid.ink.toUpperCase()==="#213F35";
  const background = point ? "#090a0b" : rony ? "#fffcf7" : cut ? "#050505" : jo ? "#F5F8FC" : bebo ? "#FFFFFF" : champagne?champagnePaper:hybrid?hybrid.paper:louran ? LOURAN_INK : firey ? fireyNashBrand.walletBackground : gourmeal ? GOURMEAL.green : demoBrand?.background ?? color(cafe.backgroundColor, "#111111");
  const channels = [1, 3, 5].map((offset) => parseInt(background.slice(offset, offset + 2), 16));
  const light = channels[0] * 0.299 + channels[1] * 0.587 + channels[2] * 0.114 > 150;
  const foreground = point ? "#ffffff" : rony ? "#38242b" : cut ? "#FFF4DB" : jo ? "#101632" : champagne?"#12392F":hybrid?hybrid.ink:louran ? "#F3EEE4" : gourmeal ? GOURMEAL.stone : walid ? "#F2EEE7" : demoBrand?.ink ?? (light ? "#111111" : "#FFFFFF");
  const target = getLoyaltyProgressTarget(member.cafe);
  const stamps = Math.max(0, Math.min(member.stamps, target));
  const ready = Boolean(member.rewardEarnedAt) || member.stamps >= target;
  const accent = bebo ? "#111111" : louran ? LOURAN_GOLD : color(cafe.primaryColor, foreground);
  const artwork = blackGold ? `<path d="M35 9H340M35 113H340" stroke="${accent}" opacity=".45"/>` : demoBrand || walid ? "" : businessCardArtwork(
    businessType, color(cafe.secondaryColor ?? "", accent), 0.26,
  );
  const escape = (value: string) => value.replace(/[&<>"\']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\'": "&apos;" })[c]!);
  const fontfile = path.join(process.cwd(), "lib/wallet/fonts/DejaVuSans.ttf");
  const textImage = async (value: string, width: number, height: number, ink=foreground) => sharp({
    text: { text: `<span foreground="${ink}">${escape(value)}</span>`,
      font: hybrid?"DejaVu Sans 164":"DejaVu Sans 48", fontfile, rgba: true },
  }).resize(width, height, { fit: "contain", background: "#00000000" }).png().toBuffer();
  const count = Math.min(target, 12);
  const circles = Array.from({ length: count }, (_, i) => {
    const x = count === 1 ? 187.5 : 60 + i * (255 / (count - 1));
    const filled = target > 12 ? i < Math.floor(stamps / target * count) : i < stamps;
    if (blackGold) {
      const radius = Math.min(18, 119 / count);
      const scale = radius / 15;
      return `<circle cx="${x}" cy="62" r="${radius}" fill="${filled ? accent : background}" stroke="${accent}"/><g transform="translate(${x - 12 * scale},${62 - 12 * scale}) scale(${scale})">${scissorsArtwork(filled ? background : accent)}</g>`;
    }
    if (barber && count <= 8) {
      return `<circle cx="${x}" cy="62" r="21" fill="${filled ? accent : background}" stroke="${accent}" stroke-width="1"/><g transform="translate(${x-12},50)" fill="none" stroke="${filled ? foreground : accent}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" opacity="${filled ? 1 : 0.55}"><circle cx="5.5" cy="6.5" r="3"/><path d="M7.8 8.25 11.5 12 20.5 6.8"/><circle cx="5.5" cy="17.5" r="3"/><path d="M7.8 15.75 11.5 12 20.5 17.2"/><circle cx="11.5" cy="12" r="1" fill="${filled ? foreground : accent}" stroke="none"/></g>`;
    }
    const radius = Math.min(19, 125 / count);
    const style = `fill="${filled ? accent : background}" stroke="${accent}" stroke-width="1.5"`;
    const marker = businessType === "VAPE" || businessType === "OTHER"
      ? `<rect x="${x - radius}" y="${62 - radius}" width="${radius * 2}" height="${radius * 2}" rx="${businessType === "VAPE" ? 4 : 11}" ${style}/>`
      : `<circle cx="${x}" cy="62" r="${radius}" ${style}/>`;
    const check = filled ? `<path d="M${x-6} 62 l4 4 l8 -9" fill="none" stroke="${background}" stroke-width="2"/>` : "";
    return marker + check;
  }).join("");
  const monthlyMedications = privatePharmacy?.monthlyMedications;
  const alma = pharmacy && cafe.id === ALMA_CAFE_ID;
  const medicationOnFront = Boolean(pharmacy && monthlyMedications && (alma || monthlyMedications.length) && !replacedAt);
  const medicationGrid = medicationOnFront;
  // Wallet crops the sides of store-card strips; keep stamps within the safe centre.
  const renderClub = async (club:NonNullable<typeof hybrid>) => {
    const {gold,pack,detail,stamps,target,rewards}=club;
    const total=gold?pack?.sessions??0:target;
    const count=gold?total-(pack?.used??0):stamps;
    const caption=gold?(pack?.frozenAt!==undefined?"PACKAGE PAUSED":pack&&!pack.start?"AWAITING ACTIVATION":"PACKAGE BALANCE"):stamps===target?"STAMP CARD":"NEXT REWARD";
    const line=detail.replace(/^(Frozen|Awaiting activation) · /,"");
    const crest=ojaLogo&&gold;
    const standard=ojaLogo&&!gold;
    if(crest){
      // Wallet crops the strip horizontally on some devices. Keep all copy in the center 60%.
      const note = club.studioNote;
      const art = ribbon(true);
      const layers = [{input:await textImage(line,666,49,ribbonGold),left:229,top:72}];
      if(note){
        const words=note.split(" ");
        let split=1;
        for(let i=2;i<words.length;i++){
          if(Math.abs(words.slice(0,i).join(" ").length-note.length/2) <
             Math.abs(words.slice(0,split).join(" ").length-note.length/2)) split=i;
        }
        const copy=note.length>30 ? words.slice(0,split).join(" ")+"\n"+words.slice(split).join(" ") : note;
        const text=await sharp({text:{text:`<span foreground="${ribbonGold}">${escape(copy)}</span>`,
          font:"DejaVu Sans 38",fontfile,rgba:true,align:"centre",spacing:7}})
          .resize(666,104,{fit:"inside",withoutEnlargement:true}).png().toBuffer({resolveWithObject:true});
        layers.push({input:text.data,left:Math.floor((1125-text.info.width)/2),top:Math.floor(253-text.info.height/2)});
      }
      return sharp(Buffer.from(art)).composite(layers).png().toBuffer();
    }
    const grid=standard&&total>=7&&total<=12;
    const columns=Math.ceil(total/2);
    const ink=grid?"#FFFFEB":foreground;
    const surface=grid?"#12392F":background;
    const steps=Array.from({length:Math.min(total,30)},(_,i)=>{
      const gift=!gold&&rewards.some(g=>g.stamp===i+1);
      const filled=i<count;
      if(gold)return `<rect x="${40*i+2}" y="14" width="36" height="8" rx="4" fill="${ink}" opacity="${filled?1:.22}"/>`;
      const row=grid&&i>=columns?1:0;
      const offset=row*(2*columns-total)*30;
      return `<g transform="translate(${grid?offset+60*(i%columns):40*i} ${row*46})" stroke="${ink}" stroke-width="1.8">
      <rect x="4" y="2" width="32" height="32" rx="12" opacity="${filled?1:gift?.8:grid?.63:.22}" fill="${filled?ink:"none"}"/>
      <path stroke-linecap="round" stroke-linejoin="round" stroke="${filled?surface:ink}" opacity="${filled||gift?1:grid?0:.32}" fill="none" d="${gift?"M20 7Q21 17 31 18Q21 19 20 29Q19 19 9 18Q19 17 20 7Z":filled?"M12 18L18 24L28 12":"M15 18H25"}"/></g>`;
    }).join("");
    const progress=total>30?`<rect width="920" y="10" height="14" fill="${ink}" opacity=".2"/><rect width="${920*count/total}" y="10" height="14" fill="${ink}"/>`:steps;
    const canvas=sharp({create:{width:1125,height:369,channels:4,background}});
    if(grid){
      const band=await sharp(Buffer.from(ribbon(false))).resize(1125,226,{fit:"fill"}).png().toBuffer();
      const marks=`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="188" viewBox="-10 0 ${columns*60} 82">${steps}</svg>`;
      return canvas.composite([
        {input:band,left:0,top:0},
        {input:Buffer.from(marks),left:82,top:19},
        {input:await textImage(line,812,42),left:156,top:275},
      ]).png().toBuffer();
    }
    return canvas.composite([
      {input:await textImage(ojaLogo?Array.from(caption).join(" "):caption,650,29,ink),left:237,top:total?57:94},
      {input:await textImage(line,900,ojaLogo?51:gold?76:54,ink),left:112,top:total?119:174},
      ...(total?[{input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="920" height="86" viewBox="0 0 ${total>30?920:total*40} 36">${progress}</svg>`),left:102,top:225}]:[])
    ]).png().toBuffer();
  };
  const hasMilestone = !points && validMilestone(member.cafe,target);
  const cutRewards = cut && hasMilestone;
  const strip = point ? await sharp(path.join(process.cwd(),"public/brands/point/strip.png")).png().toBuffer() : rony ? await sharp(path.join(process.cwd(),"public/brands/rony-el-soury/hero.png")).png().toBuffer() : cutRewards ? await cutStrip(ready ? target : stamps,member.cafe.milestoneLabel!,!!member.milestoneUsed,member.cafe.milestoneAt!,target,phone) : hasMilestone ? await sharp(Buffer.from(milestoneStrip(stamps,target,member.cafe.milestoneAt!,member.cafe.milestoneLabel!,!!member.milestoneUsed))).png().toBuffer() : jo && !points ? await sharp(Buffer.from(joStrip(ready ? target : stamps,target))).png().toBuffer() : bebo && !points ? await sharp(Buffer.from(beboStrip(ready ? target : stamps,target))).png().toBuffer() : hybrid ? await renderClub(hybrid):walid && !points ? await renderWalidStrip(ready ? target : stamps, target) : louran && !points ? await renderLouranStrip(ready ? target : stamps, target, "apple") : medicationGrid ? await renderPharmacyMedicationStrip(monthlyMedications!, background, foreground, ready ? target : stamps, target, alma) : pharmacy ? await renderPharmacyWalletStrip(ready ? target : stamps, target, "apple") : points || firey ? await renderPointsStrip(background, firey) : gourmeal ? await renderGourmealStrip(ready ? target : stamps, target) : demoBrand ? await renderDemoCafeStrip(demoBrand, ready ? target : stamps, target) : vapeShop ? await renderMbVapeAppleStrip(ready ? target : stamps, target) : await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369" viewBox="0 0 375 123"><rect width="375" height="123" fill="${background}"/>${artwork}${circles}</svg>`))
    .composite([
      { input: await textImage(ready ? "YOUR REWARD IS READY" : "A LITTLE CLOSER TO YOUR REWARD", 840, 35), left: 142, top: 30 },
      { input: await textImage(ready ? rewardName : `${stamps} of ${target} ${barber ? "visits" : "stamps"}`, 800, 44), left: 162, top: 292 },
    ]).png().toBuffer();
  const initials = member.cafe.name.trim().split(/\s+/).slice(0, 2)
    .map(word => Array.from(word)[0]).join("").toUpperCase() || "B";
  // Use the original mark as an alpha mask so the paper shows through.
  const clubLogo = async () => {
    const mask = await sharp(path.join(process.cwd(),"public/brands/oja/logo.jpg")).resize(240,126).greyscale().linear(-1.85,442).raw().toBuffer();
    return sharp({create:{width:240,height:126,channels:3,background:foreground}}).joinChannel(mask,{raw:{width:240,height:126,channels:1}}).png().toBuffer();
  };
  const customLogo = point || rony || cut || jo || bebo ? null : ojaLogo?await clubLogo():hybrid?await uploadedLogo(hybrid.logo):louran || mbVape || demoBrand || gourmeal ? null : await uploadedLogo(member.cafe.logoUrl);
  const iconSize = gourmeal ? 38 : 29;
  const icon = point ? await sharp(path.join(process.cwd(),"public/brands/point/logo.webp")).resize(87,87,{fit:"contain",background:"#090a0b"}).png().toBuffer() : rony ? await sharp(path.join(process.cwd(),"public/brands/rony-el-soury/apple-r.png")).resize(87,87).png().toBuffer() : phone ? await sharp(path.join(process.cwd(),"public/brands/luxurious-phone/icon.webp")).resize(87,87).png().toBuffer() : cut ? await sharp(path.join(process.cwd(),"public/brands/cut-n-shave/logo.webp"))
    .extract({left:324,top:189,width:312,height:312}).resize(87,87).png().toBuffer() : jo ? await sharp(path.join(process.cwd(),"public/brands/jo/icon.png")).resize(87,87).png().toBuffer() : bebo ? await sharp(path.join(process.cwd(),"public/brands/bebo/icon.png")).resize(87,87).png().toBuffer() : louran ? await renderLouranCrest(87, 87) : pharmacy ? await renderPharmacyWalletIcon(87) : firey ? await renderFireyWalletMark("wallet-icon", 87, 87) : gourmeal ? await renderGourmealIcon(iconSize * 3) : demoBrand ? await renderDemoCafeIcon(demoBrand, iconSize * 3) : mbVape ? await renderMbVapeLogo(87, 87, "#ffffff", 8) : await sharp({ create: { width: 87, height: 87, channels: 4, background } })
    .composite([{ input: await textImage(initials, 66, 60), left: 10, top: 13 }]).png().toBuffer();
  const logoWidth = point ? 76 : rony ? 106 : cut ? 148 : jo ? 94 : bebo ? 144 : hybrid&&customLogo?80:louran ? LOURAN_HEADER_WIDTH : firey ? 106 : gourmeal ? 118 : mbVape ? 60 : customLogo ? 40 : 32;
  const logoHeight = point ? 45 : rony ? 48 : cut ? 46 : jo ? 50 : bebo ? 44 : hybrid&&customLogo?42:louran ? LOURAN_HEADER_HEIGHT : gourmeal || mbVape ? 42 : 32;
  async function beboHeader() {
    // Fit the face and wordmark side by side in the short Apple Wallet header.
    const source = sharp(path.join(process.cwd(), "public/brands/bebo/logo.png"));
    const [face, lettering] = await Promise.all([
      source.clone().extract({left:0,top:0,width:155,height:434}).resize({height:132}).png().toBuffer(),
      source.clone().extract({left:155,top:200,width:469,height:167}).resize({width:363}).png().toBuffer(),
    ]);
    return sharp({create:{width:432,height:132,channels:3,background:"#ffffff"}})
      .composite([{input:face,left:0,top:0},{input:lettering,left:62,top:1}])
      .png().toBuffer().then(buffer => sharp(buffer).ensureAlpha().unflatten().png().toBuffer());
  }
  const logo = point ? await textImage("CAR SERVICE",228,27,"#ffce08").then(bytes=>sharp(bytes).resize(228,135,{fit:"contain",background:"#00000000"}).png().toBuffer()) : rony ? await sharp(path.join(process.cwd(),"public/brands/rony-el-soury/apple-header.png")).png().toBuffer() : cut ? await cutHeader(phone) : jo ? await sharp(path.join(process.cwd(),"public/brands/jo/card.png")).resize(282,150,{fit:"contain",background:"#00000000"}).png().toBuffer() : bebo ? await beboHeader() : louran ? await renderLouranHeader() : firey ? await renderFireyWalletMark("wordmark", logoWidth * 3, logoHeight * 3) : gourmeal ? await renderGourmealWordmark(logoWidth * 3, logoHeight * 3, "left") : demoBrand ? await renderDemoCafeIcon(demoBrand, logoWidth * 3) : mbVape ? await renderMbVapeLogo(logoWidth * 3, logoHeight * 3, background) : customLogo ?? await sharp(icon)
    .resize(logoWidth * 3, logoHeight * 3).png().toBuffer();
  const stripHeight = medicationOnFront || (!points && vapeShop) ? 144 : 123;
  const locations = hybrid || member.marketingConsentAt === null ? [] : walletLocations(notificationSettings);
  const nearby = locations.length ? notificationSettings : null;
  const [icon1x, icon2x, logo1x, logo2x, strip1x, strip2x, signerCert, signerKey, wwdr] = await Promise.all([
    sharp(icon).resize(iconSize, iconSize).png().toBuffer(),
    sharp(icon).resize(iconSize * 2, iconSize * 2).png().toBuffer(),
    sharp(logo).resize(logoWidth, logoHeight).png().toBuffer(),
    sharp(logo).resize(logoWidth * 2, logoHeight * 2).png().toBuffer(),
    sharp(strip).resize(375, stripHeight).png().toBuffer(),
    sharp(strip).resize(750, stripHeight * 2).png().toBuffer(),
    credential("CERT", passType), credential("KEY", passType), credential("WWDR"),
  ]);
  const pass = new PKPass(
    { "icon.png": icon1x, "icon@2x.png": icon2x, "icon@3x.png": icon,
      "logo.png": logo1x, "logo@2x.png": logo2x, "logo@3x.png": logo,
      "strip.png": strip1x, "strip@2x.png": strip2x, "strip@3x.png": strip },
    { signerCert, signerKey, wwdr, signerKeyPassphrase: walletKeyPassphrase(passType) },
    { serialNumber: serial,
      passTypeIdentifier: passType,
      teamIdentifier: process.env.APPLE_WALLET_TEAM_ID!,
      ...(nearby ? { maxDistance: nearby.nearbyMaxDistance ?? 150 } : walid ? { maxDistance: 150 } : {}),
      organizationName: displayName,
      ...(point || rony || cut || jo || bebo || gourmeal || firey || louran || ojaLogo ? {} : { logoText: displayName }),
      description: cut ? displayName : jo ? "JO Barbershop" : bebo ? "BEBO Barbershop" : `${displayName} loyalty card`,
      ...(replacedAt ? { voided: true } : {}),
      ...(privatePharmacy ? { sharingProhibited: true } : {}),
      ...(walletUpdatesEnabled() ? { webServiceURL: privatePharmacy ? pharmacyWalletServiceUrl() : process.env.APPLE_WALLET_WEB_SERVICE_URL!.replace(/\/$/, ""), authenticationToken: walletAuthToken(serial, passType) } : {}),
      backgroundColor: rgb(background), foregroundColor: rgb(foreground), labelColor: rgb(point ? "#ffce08" : rony ? "#853c53" : cut ? "#EACC8A" : louran ? LOURAN_GOLD : gourmeal ? GOURMEAL.sand : demoBrand?.muted ?? foreground) },
  );
  pass.type = "storeCard";
  if (nearby) {
    pass.setLocations(...locations.map(({latitude, longitude, message}) => ({latitude, longitude, relevantText: message})));
  }
  if(hybrid){
    pass.headerFields.push({key:`membership-${hybrid.gold ? "points" : "stamps"}-${hybrid.value}`,label:(ojaLogo?hybrid.title.replace(/^OJA\s+/i,""):hybrid.title).toUpperCase(),value:hybrid.value+(hybrid.gold?" pts":" stamps")});
    pass.secondaryFields.push({key:"name",label:"MEMBER",value:member.name},{key:"expiry",label:(hybrid.expiryLabel??"Expires").toUpperCase(),value:hybrid.expiry})
    if(ojaLogo && hybrid.gold && hybrid.pack) {
      const remaining = hybrid.pack.sessions - hybrid.pack.used;
      pass.auxiliaryFields.push({key:"sessions",label:"SESSIONS LEFT",value:remaining+" of "+hybrid.pack.sessions});
      pass.backFields.push({key:"packageBalance",label:"PACKAGE & POINTS",value:hybrid.savedPoints+" points · "+remaining+" of "+hybrid.pack.sessions+" sessions left · "+hybrid.expiry});
    }
    if(ojaLogo && hybrid.gold && hybrid.pack && !hybrid.pack.start)
      pass.backFields.push({key:"activation",label:"PACKAGE VALIDITY",value:hybrid.pack.days+" days from first session"});
    pass.backFields.push({key:"club",label:"CLUB UPDATE",value:hybrid.message||hybrid.title,changeMessage:"%@"},{key:"online",label:ojaLogo?"Rewards & Referrals":"Rewards and history",value:cardUrl},{key:"news",label:"NEWS",value:walletCampaignFieldValue(message),changeMessage:"%@"})
    pass.setBarcodes({format:"PKBarcodeFormatQR",message:"BL:"+member.publicToken,messageEncoding:"iso-8859-1",altText:member.memberNumber})
    return pass.getAsBuffer()
  }
  if (walid && !points) {
    if (!nearby && member.marketingConsentAt !== null) pass.setLocations({ latitude: 31.2299403, longitude: 29.9547298,
      relevantText: "Near Waleed Saad? Have your loyalty card ready for your next visit." });
    pass.backFields.push({ key: "walid-reward-status", label: "REWARD STATUS",
      value: ready ? `Your reward is ready at ${displayName}: ${rewardName}.` : "Record visits to earn your reward.",
      changeMessage: "%@" });
    pass.backFields.push({ key: "shop-location", label: "FIND WALEED SAAD",
      value: "467 Abou Quer, Fleming, Alexandria\nhttps://maps.app.goo.gl/DLqwQhwqEPJCnfpd8" });
  }
  const balanceChangeMessage = pharmacy ? (ready ? "Your pharmacy reward is ready. Loyalty stamps: %@." : "Your pharmacy visit has been recorded. Loyalty stamps: %@.") : points ? pointsChangeMessage(firey, member.pointsTransactions?.[0]?.kind, notificationSettings) : notificationSettings
    ? walletProgressChangeMessage(ready, rewardName, notificationSettings, !ready && stamps === 0)
    : "Your loyalty progress is now %@.";
  if(hasMilestone) pass.backFields.push({key:"milestone",label:"Stamp "+member.cafe.milestoneAt,value:member.cafe.milestoneReward+(member.milestoneUsed?" · Used":stamps>=member.cafe.milestoneAt!?" · Available":"")});
  const balance = points ? pointsValue : `${(gourmeal || demoBrand) && ready ? target : stamps}/${target}`;
  const balanceLabel = points ? (firey ? "FLAMES" : "POINTS") : ready ? "REWARD READY" : barber ? "VISITS" : "STAMPS";
  const almaStamps = alma && !points && !replacedAt;
  const medicationNotice = privatePharmacy?.monthlyMedications && privatePharmacy.notice && !privatePharmacy.priorNotice;
  if (almaStamps) {
    // Wallet highlights changes to a matching front field. Keep the count in
    // place, but use the original stable balance key in Pass Details for alerts.
    pass.headerFields.push({ key: `alma-stamps-${stamps}-${target}`, label: balanceLabel, value: balance });
    const suffix = (ready ? notificationSettings?.rewardSuffix
      : stamps === 0 ? notificationSettings?.resetSuffix : notificationSettings?.stampSuffix)?.trim();
    const template = stamps === 0 && !ready ? "Your loyalty progress is now %@." : balanceChangeMessage;
    const alert = suffix ? `${template} ${suffix.replace(/%/g, "%%")}` : template;
    // A new missing-item notice takes priority. Update progress silently so
    // Wallet shows only the pharmacy's message and the missing names.
    pass.backFields.push({ key: "balance", label: balanceLabel, value: balance,
      ...(!medicationNotice ? { changeMessage: alert } : {}) });
  } else {
    // Follow the pharmacy pattern: keep alerts stable in Pass Details while
    // replacing the visible field when its value changes.
    pass.headerFields.push({ key: `progress-${points ? "points" : "stamps"}-${balance}`, label: balanceLabel, value: balance });
    pass.backFields.push({ key: "balance", label: balanceLabel, value: balance,
      ...(walid ? {} : { changeMessage: balanceChangeMessage }) });
  }
  if (medicationOnFront) {
    // Keep the member name in its own front-facing field. The strip and header already show stamp progress.
    pass.secondaryFields.push({ key: "member", label: "MEMBER", value: member.name });
    pass.auxiliaryFields.push({ key: "reward", label: "YOUR REWARD", value: rewardName });
    pass.backFields.push({ key: "pharmacy-next-reward", label: ready ? "STATUS" : "VISITS LEFT", value: ready ? "Ready to redeem" : String(Math.max(0, target - stamps)) });
  } else {
    pass.secondaryFields.push({ key: "member", label: "MEMBER", value: member.name });
  }
  if (points && !medicationOnFront) {
    if (rony || point) {
      const { prisma } = await import("@/lib/prisma");
      const salon = await prisma.cafe.findUniqueOrThrow({
        where: { slug: cafe.slug },
        select: { pointsPerHundred: true, pointsRewards: {
          where: displayedRewards(), orderBy: rewardDisplayOrder,
          take: 20, select: {cost:true,name:true,archivedAt:true}
        }}
      });
      pass.backFields.push({key:"salon-location",label:point?"POINT · DIRECTIONS":"ZEZINIA · DIRECTIONS",value:point?"https://maps.app.goo.gl/sbEDAPKngALcuAY97":"https://maps.app.goo.gl/arCTdXuV8PtP3VgL6"});
      if (salon.pointsRewards.length) pass.backFields.push({key:"salon-gifts",label:point?"POINT REWARDS":"SALON REWARDS",value:salon.pointsRewards.map(r=>r.name+" · "+r.cost.toString()+" points"+(r.archivedAt ? " · Unavailable" : "")).join("\n")});
      const cost = salon.pointsRewards.find(r => !r.archivedAt)?.cost;
      const remaining = cost?.minus(typeof member.pointsBalance === "string" ? member.pointsBalance : member.pointsBalance?.toFixed() ?? "0");
      pass.secondaryFields.push(remaining
        ? {key:"salon-progress",label:"REWARD STATUS",value:remaining.lte(0) ? "Reward available" : remaining.ceil().toString()+" pts to go"}
        : {key:"salon-earn",label:"PER 100 EGP",value:salon.pointsPerHundred.toString()+" points"});
    } else pass.secondaryFields.push({ key: "rewards-hint", label: "VIEW REWARDS", value: "••• → Pass Details" });
  } else if (hasMilestone) {
    const at = member.cafe.milestoneAt!;
    const first = String(at).padStart(2,"0");
    const last = String(target).padStart(2,"0");
    const unit = barber ? " VISITS" : " STAMPS";
    pass.auxiliaryFields.push(
      {key:"first-reward",label:first+(member.milestoneUsed?" · USED":stamps>=at?" · READY":unit),value:member.cafe.milestoneReward!},
      {key:"reward",label:last+(ready?" · READY":unit),value:rewardName}
    );
    pass.backFields.push({key:"final-reward",label:last+unit,value:rewardName});
  } else if (!firey && !medicationOnFront) {
    pass.auxiliaryFields.push({ key: "reward", label: "YOUR REWARD", value: rewardName });
  }
  if (replacedAt) {
    pass.setExpirationDate(replacedAt);
    pass.backFields.push({ key: "replacement", label: "CARD REPLACED",
      value: "Use the verified pharmacy card already added to Apple Wallet." });
    return pass.getAsBuffer();
  }
  pass.backFields.push({ key: "member-message", label: "CARD UPDATE",
    value: walletCampaignFieldValue(message), ...(!pharmacy || message?.text ? { changeMessage: "%@" } : {}) });
  if (privatePharmacy?.monthlyMedications) pass.backFields.push({
    key: "pharmacy-monthly-medications", label: "الأدوية الشهرية / MONTHLY MEDICATIONS",
    value: privatePharmacy.monthlyMedications.join("\n") || "No monthly medications recorded.",
  });
  if (privatePharmacy) pass.backFields.push({ key: "pharmacy-availability", label: "PHARMACY UPDATE",
    value: privatePharmacy.notice ?? (privatePharmacy.missingMedications?.length ? "Your pharmacy is checking medication availability." : "No current medication availability update."),
    ...(medicationNotice ? { changeMessage: "%@" } : {}) });
  if (privatePharmacy?.missingMedications?.length) pass.backFields.push({
    key: "pharmacy-missing-items", label: "الأدوية غير المتوفرة / MISSING MEDICATIONS",
    value: privatePharmacy.missingMedications.join("\n"),
  });
  pass.backFields.push(
    { key: "progress", label: point ? "Your POINT card & rewards" : rony ? "Your salon card & rewards" : points ? "View rewards & get a reward QR" : "Live stamps & rewards", value: cardUrl },
    { key: "instructions", label: "How to use", value: point || rony ? "Show your membership QR at reception to earn points or redeem a reward." : medicationOnFront ? "Show this loyalty QR at the pharmacy to record your visit." : points ? "Show your membership QR to earn points. To redeem, open the rewards link, choose a reward and show its timed QR to the cashier." : "Show this QR code at checkout. Open your online card for your current stamps and rewards." },
    { key: "provider", label: "Powered by", value: "BeLoyal" },
  );
  // The QR contains only the existing opaque loyalty token, never medication data.
  pass.setBarcodes({ format: "PKBarcodeFormatQR", message: `BL:${member.publicToken}`, messageEncoding: "iso-8859-1", altText: member.memberNumber });
  return pass.getAsBuffer();
}
