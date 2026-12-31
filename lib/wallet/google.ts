import { displayedRewards, rewardDisplayOrder } from "../business/reward-display";
import { validMilestone } from "../business/milestone";
import { isJo } from "@/lib/business/jo";
import { isBebo } from "@/lib/business/bebo";
import { ojaStrip } from "../business/oja";
import { walidStripPath } from "@/lib/business/walid-saad";
import { BLACK_GOLD_THEME, LOURAN_CREST_PATH, LOURAN_INK, louranStripPath } from "@/lib/business/black-gold";
import { getWalletNotificationSettings } from "./notification-settings";
import { pharmacyArtworkPath } from "../pharmacy/branding";
import { fireyNashBrand, walletPointsValue } from "../business/points";
import { getRewardName } from "../business/terminology";
import { createHash, randomUUID, sign } from "node:crypto";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getLoyaltyProgressTarget } from "@/lib/business/loyalty-target";
import { getMbVapeBrandColors, isMbVape, MB_VAPE_ARTWORK_PATH, walletBusinessName } from "../business/mb-vape";
import { GOURMEAL, gourmealStripPath, isGourmeal } from "../business/gourmeal";
import { walletLocations } from "./notification-text";
import type { WalletMember } from "./apple";
import { demoCafeArtworkPath, displayWalletReward, getDemoCafeCard } from "../business/demo-cafe-cards";

export class GoogleWalletError extends Error {
  constructor(public readonly stage: string, public readonly status?: number) {
    super(`Google Wallet failed at ${stage}`);
  }
}

export function googleWalletEnabled() {
  return process.env.GOOGLE_WALLET_ENABLED === "true" &&
    Boolean(process.env.GOOGLE_WALLET_ISSUER_ID && process.env.GOOGLE_WALLET_CLIENT_EMAIL &&
      process.env.GOOGLE_WALLET_PRIVATE_KEY && process.env.GOOGLE_WALLET_SITE_URL && process.env.GOOGLE_WALLET_LOGO_URL);
}
export function normalizeGoogleWalletKey(value: string) {
  let key = value.trim();
  // Accept the JSON field value, a quoted JSON string, or a service-account JSON file.
  if (key.startsWith('"') || key.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(key.replace(/,\s*$/, ""));
      if (typeof parsed === "string") key = parsed;
      else if (parsed && typeof parsed === "object" && "private_key" in parsed && typeof parsed.private_key === "string") key = parsed.private_key;
    } catch { /* Leave malformed input for the signing validator. */ }
  }
  return key.replace(/\\r/g, "\r").replace(/\\n/g, "\n").trim();
}
function jwt(payload: object) {
  const encoded = [ { alg: "RS256", typ: "JWT" }, payload ].map(value => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  try { return `${encoded}.${sign("RSA-SHA256", Buffer.from(encoded), normalizeGoogleWalletKey(process.env.GOOGLE_WALLET_PRIVATE_KEY!)).toString("base64url")}`; } catch { throw new GoogleWalletError("signing"); }
}
const objectId = (id: string) => `${process.env.GOOGLE_WALLET_ISSUER_ID}.member_${createHash("sha256").update(id).digest("hex")}`;
const classId = (slug: string) => `${process.env.GOOGLE_WALLET_ISSUER_ID}.cafe_${createHash("sha256").update(slug).digest("hex")}`;
let cachedToken: { value: string; expires: number } | undefined;
async function accessToken() {
  if (cachedToken && cachedToken.expires > Date.now() + 60000) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt({
      iss: process.env.GOOGLE_WALLET_CLIENT_EMAIL, scope: "https://www.googleapis.com/auth/wallet_object.issuer",
      aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }) }) });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    const code = ["invalid_grant", "invalid_client", "invalid_scope", "unauthorized_client"].includes(failure.error) ? failure.error : "rejected";
    const description = typeof failure.error_description === "string" ? failure.error_description.toLowerCase() : "";
    const reason = description.includes("signature") ? "signature" : description.includes("expired") || description.includes("timeframe") ? "time" : description.includes("account") ? "account" : "other";
    throw new GoogleWalletError(`authentication:${code}:${reason}`, response.status);
  }
  const data = await response.json();
  cachedToken = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return cachedToken.value;
}
async function api(path: string, method: string, body?: object) {
  return fetch(`https://walletobjects.googleapis.com/walletobjects/v1/${path}`, {
    method, signal: AbortSignal.timeout(10000), headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}) });
}
function walletImage(url: URL, label: string) {
  return { sourceUri: { uri: url.href }, contentDescription: { defaultValue: { language: "en-US", value: label } } };
}

export function googleWalletObject(member: WalletMember, settings?: GoogleLocation) {
  const target = getLoyaltyProgressTarget(member.cafe);
  const ready = Boolean(member.rewardEarnedAt) || member.stamps >= target;
  const stamps = Math.max(0, Math.min(member.stamps, target));
  const site = process.env.GOOGLE_WALLET_SITE_URL!;
  const mbVape = isMbVape(member.cafe);
  const gourmeal = isGourmeal(member.cafe);
  const demoBrand = getDemoCafeCard(member.cafe);
  const artTarget = Math.min(target, 99);
  const artStamps = ready ? artTarget : Math.min(stamps, artTarget);
  const progress = ready ? "Reward ready" : `${stamps}/${target} stamps`;
  const points = member.cafe.loyaltyMode === "POINTS";
  const firey = member.cafe.slug === fireyNashBrand.slug;
  const hasMilestone = !points && validMilestone(member.cafe,target);
  const heroImage = member.cafe.slug==="point" ? walletImage(new URL("/brands/point/strip.png",site),"POINT") : member.cafe.slug === "rony-el-soury" ? walletImage(new URL("/brands/rony-el-soury/hero.png",site),member.cafe.name) : hasMilestone ? walletImage(new URL(`/api/wallet/artwork/milestone?s=${stamps}${member.cafe.slug==="luxurious-phone"?"&phone=1":""}&t=${target}&a=${member.cafe.milestoneAt}&l=${encodeURIComponent(member.cafe.milestoneLabel!)}&u=${member.milestoneUsed?1:0}`,site),progress) : isJo(member.cafe) && !points ? walletImage(new URL(`/api/wallet/artwork/jo?stamps=${artStamps}&target=${artTarget}`, site), progress) : isBebo(member.cafe) ? walletImage(new URL("/brands/bebo/hero.png", site), "BEBO Barbershop") : firey ? walletImage(new URL(fireyNashBrand.walletStrip, site), "Firey Nash") : points ? undefined : member.cafe.slug === "walid-saad" ? walletImage(new URL(walidStripPath(artStamps, artTarget), site), progress) : gourmeal ? walletImage(new URL(gourmealStripPath(artStamps, artTarget, "google-strip"), site), progress)
    : demoBrand ? walletImage(new URL(demoCafeArtworkPath(demoBrand, "google-strip", { stamps: artStamps, target: artTarget }), site), progress) : mbVape
    ? walletImage(new URL(`${MB_VAPE_ARTWORK_PATH}?asset=strip&stamps=${artStamps}&target=${artTarget}`, site),
        ready ? "All stamps collected. Reward ready." : `${stamps} of ${target} stamps collected.`)
    : member.cafe.theme === BLACK_GOLD_THEME ? walletImage(new URL(member.cafe.slug === "mr-louran" ? louranStripPath(artStamps, artTarget) : `/api/wallet/artwork/black-gold?stamps=${artStamps}&target=${artTarget}`, site), progress)
    : member.cafe.businessType === "PHARMACY" ? walletImage(new URL(pharmacyArtworkPath(artStamps, artTarget), site), progress) : undefined;
  return { id: objectId(member.id), classId: classId(member.cafe.slug), state: "ACTIVE",
    accountId: member.memberNumber, accountName: member.name,
    barcode: { type: "QR_CODE", value: `BL:${member.publicToken}`, alternateText: member.memberNumber },
    loyaltyPoints: { label: points ? (firey ? "FLAMES" : "POINTS") : ready ? "REWARD READY" : member.cafe.businessType === "BARBERSHOP" ? "VISITS" : "STAMPS",
      balance: { string: points ? walletPointsValue(member.pointsBalance, "0") : `${(gourmeal || demoBrand) && ready ? target : stamps}/${target}` } },
    ...(heroImage ? { heroImage } : {}),
    merchantLocations: member.marketingConsentAt ? walletLocations(settings).map(({ latitude, longitude }) => ({ latitude, longitude })) : [],
    textModulesData: points ? [
      { id: "checkout", header: "AT CHECKOUT", body: member.cafe.slug==="point" || member.cafe.slug==="rony-el-soury" ? "Show your membership QR at reception to earn points or redeem a reward." : "Show your membership QR to earn points. Open View rewards below to get a timed reward QR." },
    ] : [
      { id: "reward", header: "YOUR REWARD", body: demoBrand?.id === "loretto" ? displayWalletReward(getRewardName(member.cafe)) : getRewardName(member.cafe) },
      ...(mbVape ? [{ id: "progress", header: "STAMPS", body: progress }] : []),
      ...(hasMilestone ? [{id:"milestone",header:"Stamp "+member.cafe.milestoneAt,body:member.cafe.milestoneReward+(member.milestoneUsed?" · Used":stamps>=member.cafe.milestoneAt!?" · Available":"")}] : []),
      ...(demoBrand ? [{ id: "progress", header: ready ? "REWARD READY" : "STAMPS", body: `${ready ? target : stamps}/${target}` }] : []),
    ],
    linksModuleData: { uris: [...(member.cafe.slug==="point" ? [{id:"directions",uri:"https://maps.app.goo.gl/sbEDAPKngALcuAY97",description:"Directions · POINT"}] : member.cafe.slug==="rony-el-soury" ? [{id:"directions",uri:"https://maps.app.goo.gl/arCTdXuV8PtP3VgL6",description:"Directions · Zezinia"}] : []), { id: "card", uri: new URL(`/card/${member.publicToken}`, site).href, description: points ? "View rewards" : "Open your BeLoyal card" }] } };
}
type GoogleBrand = WalletMember["cafe"] & { logoUrl?: string | null };
type GoogleLocation = Parameters<typeof walletLocations>[0];
export function googleClassBrand(savedCafe: GoogleBrand, settings?: GoogleLocation) {
  const cafe = getMbVapeBrandColors(savedCafe);
  const mbVape = isMbVape(cafe);
  const gourmeal = isGourmeal(cafe);
  const demoBrand = getDemoCafeCard(cafe);
  const displayName = demoBrand?.id === "kato" ? demoBrand.name : walletBusinessName(cafe);
  const fallback = new URL(process.env.GOOGLE_WALLET_LOGO_URL!);
  let logo = fallback;
  try { if (cafe.logoUrl) { const candidate = new URL(cafe.logoUrl); if (candidate.protocol === "https:") logo = candidate; } } catch { /* use fallback */ }
  const site = process.env.GOOGLE_WALLET_SITE_URL!;
  const firey = cafe.slug === fireyNashBrand.slug;
  const oja = cafe.slug === "oja" && cafe.loyaltyMode === "HYBRID";
  if(cafe.slug==="point") logo=new URL("/brands/point/icon.png",site);
  if(cafe.slug==="rony-el-soury") logo=new URL("/brands/rony-el-soury/signature-r.png",site);
  if(cafe.slug==="luxurious-phone")logo=new URL("/brands/luxurious-phone/icon.webp",site);
  if(cafe.slug==="cut-n-shave")logo=new URL("/brands/cut-n-shave/logo.webp",site);
  if(oja || cafe.logoUrl==="/brands/oja/logo.jpg")logo=new URL("/brands/oja/logo.jpg",site);
  if (cafe.businessType === "PHARMACY" && logo === fallback) logo = new URL("/api/wallet/artwork/pharmacy?asset=icon", site);
  const louran = cafe.slug === "mr-louran" && cafe.theme === BLACK_GOLD_THEME;
  if (isJo(cafe)) logo = new URL("/brands/jo/icon.png",site);
  if (isBebo(cafe)) logo = new URL("/brands/bebo/icon.png", site);
  if (louran) logo = new URL(LOURAN_CREST_PATH, site);
  if (firey) logo = new URL(fireyNashBrand.walletIcon, site);
  if (mbVape) logo = new URL(MB_VAPE_ARTWORK_PATH + "?asset=icon&v=2", site);
  if (demoBrand) logo = new URL(demoCafeArtworkPath(demoBrand, "icon"), site);
  if (gourmeal) logo = new URL(GOURMEAL.artwork + "?asset=icon&v=3", site);
  return {
    issuerName: gourmeal || firey || demoBrand ? "BeLoyal" : displayName,
    programName: oja ? "OJA Club" : mbVape || demoBrand || gourmeal || firey ? displayName : `${displayName} Rewards`,
    programLogo: walletImage(logo, displayName),
    ...(gourmeal || mbVape || demoBrand ? {
      ...(gourmeal ? { wideProgramLogo: walletImage(new URL(GOURMEAL.artwork + "?asset=wide-icon&v=3", site), displayName) } : {}),
      ...(isJo(cafe) ? {wideProgramLogo:walletImage(new URL("/brands/jo/card.png",site),displayName)} : {}),
      ...(mbVape ? { wideProgramLogo: walletImage(new URL(MB_VAPE_ARTWORK_PATH + "?asset=google-logo&v=2", site), displayName) } : {}),
      accountNameLabel: "MEMBER",
      classTemplateInfo: {
        ...(mbVape || demoBrand ? {
          cardBarcodeSectionDetails: {
            firstTopDetail: { fieldSelector: { fields: [{ fieldPath: "object.textModulesData['progress']" }] } },
          },
        } : {}),
        cardTemplateOverride: {
          cardRowTemplateInfos: [{
            twoItems: {
              startItem: { firstValue: { fields: [{ fieldPath: "object.accountName" }] } },
              endItem: { firstValue: { fields: [{ fieldPath: "object.textModulesData['reward']" }] } },
            },
          }],
        },
      },
    } : {}),
    ...(oja ? {
      accountNameLabel:"Member",
      classTemplateInfo:{cardTemplateOverride:{cardRowTemplateInfos:[
        {twoItems:{
          startItem:{firstValue:{fields:[{fieldPath:"object.accountName"}]}},
          endItem:{firstValue:{fields:[{fieldPath:"object.textModulesData['balance']"}]}},
        }},
        {oneItem:{item:{firstValue:{fields:[{fieldPath:"object.textModulesData['status']"}]}}}},
      ]}},
    } : {}),
    reviewStatus: "UNDER_REVIEW",
    hexBackgroundColor: cafe.slug==="point" ? "#090a0b" : cafe.slug==="rony-el-soury" ? "#fffcf7" : ["luxurious-phone","cut-n-shave"].includes(cafe.slug) ? "#050505" : isJo(cafe) ? "#F5F8FC" : isBebo(cafe) ? "#FFFFFF" : oja ? "#FFF7DE" : louran ? LOURAN_INK : firey ? fireyNashBrand.walletBackground : gourmeal ? GOURMEAL.green : demoBrand?.background ?? (/^#[0-9a-f]{6}$/i.test(cafe.backgroundColor) ? cafe.backgroundColor : "#111111"),
    ...(settings ? { merchantLocations: [] } : {}),
  };
}
export async function updateGoogleWalletClass(cafe: GoogleBrand, settings?: GoogleLocation) {
  if (!googleWalletEnabled()) return;
  const response = await api(`loyaltyClass/${classId(cafe.slug)}`, "PATCH", { ...googleClassBrand(cafe, settings), heroImage: null });
  if (!response.ok && response.status !== 404) throw new GoogleWalletError("class-update", response.status);
}
export function scheduleGoogleWalletBrandUpdate(cafe: GoogleBrand) {
  if (!googleWalletEnabled()) return;
  after(async () => {
    try {
      await updateGoogleWalletClass(cafe);
    } catch (error) {
      console.warn("Google Wallet branding update failed", error);
    }
  });
}

export async function googleWalletHasUsers(id: string) {
  if (!googleWalletEnabled()) return false;
  const response = await api(`loyaltyObject/${objectId(id)}`, "GET");
  if (response.status === 404) return false;
  if (!response.ok) throw new GoogleWalletError("audience", response.status);
  return (await response.json()).hasUsers === true;
}
export async function sendGoogleWalletMessage(id: string, campaignId: string, business: string, message: string) {
  if (!await googleWalletHasUsers(id)) return false;
  const response = await api(`loyaltyObject/${objectId(id)}/addMessage`, "POST", { message: { id: campaignId, header: business, body: message.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), messageType: "TEXT_AND_NOTIFY" } });
  if (!response.ok) throw new GoogleWalletError("message", response.status);
  return true;
}
export function hybridGoogleFields(h:{title:string,label:string,value:string,detail:string,studioNote?:string,expiryLabel?:string,expiry:string,message:string}) {
 return {loyaltyPoints:{label:h.title+" · "+h.label,balance:{string:h.value}},textModulesData:[{id:"status",header:h.detail,body:(h.studioNote ? h.studioNote+"\n" : "")+(h.expiryLabel??"Expires")+" · "+h.expiry},{id:"update",header:"Club update",body:h.message||h.title}]}
}
async function currentObject(member:WalletMember,settings?:GoogleLocation){
 const object=googleWalletObject(member,settings)
 if(member.cafe.slug==="rony-el-soury" || member.cafe.slug==="point"){
   const {prisma}=await import("@/lib/prisma")
   const gifts=await prisma.pointsReward.findMany({
     where:{cafe:{slug:member.cafe.slug}, ...displayedRewards()},
     orderBy:rewardDisplayOrder,take:8,select:{name:true,cost:true,archivedAt:true}
   })
   return {...object,textModulesData:[...object.textModulesData,...gifts.map((gift,i)=>({id:"salon-"+i,header:gift.name,body:gift.cost.toString()+" points"+(gift.archivedAt ? " · Unavailable" : "")}))]}
 }
 if(member.cafe.loyaltyMode!=="HYBRID")return object
 const data=await (await import("@/lib/hybrid/store")).walletData(member.id)
 const base={...object,...hybridGoogleFields(data),merchantLocations:[]};
 if(data.logo!=="/brands/oja/logo.jpg")return {...base,heroImage:undefined};
 const saved = !data.gold && data.savedPoints ? " · "+data.savedPoints.toLocaleString("en-US")+" pts" : "";
 const status=data.gold ? {id:"status",header:data.expiryLabel,body:data.expiry}
   : {id:"status",header:"Next reward",body:data.detail};
 return {...base,
   loyaltyPoints:{label:data.gold?"Gold · Points":"Standard · Stamps",balance:{string:data.value+saved}},
   heroImage:walletImage(new URL(ojaStrip(data,data.stamps),process.env.GOOGLE_WALLET_SITE_URL!),data.gold?data.detail:data.value+" stamps"),
   textModulesData:[
     {id:"balance",header:data.gold?"Gold · Points":"Standard · Stamps",body:data.value+saved},
     status,
     ...(data.gold ? [{id:"sessions",header:"Package",body:data.detail},
       ...(data.studioNote?[{id:"offer",header:"Points rewards",body:data.studioNote}]:[])]
       : [{id:"expiry",header:"Stamp expiry",body:data.expiry}]),
     ...base.textModulesData.slice(1),
   ],
   linksModuleData:{uris:object.linksModuleData.uris.map(link=>({...link,description:"Rewards & Referrals"}))},
 };
}
export async function createGoogleWalletLink(member: WalletMember & { cafe: GoogleBrand }, settings?: GoogleLocation) {
  const site = new URL(process.env.GOOGLE_WALLET_SITE_URL!);
  const logo = new URL(process.env.GOOGLE_WALLET_LOGO_URL!);
  if (site.protocol !== "https:" || logo.protocol !== "https:") throw new GoogleWalletError("urls");
  const passClass = { id: classId(member.cafe.slug), ...googleClassBrand(member.cafe, settings) };
  const createdClass = await api("loyaltyClass", "POST", passClass);
  if (createdClass.status === 409) await updateGoogleWalletClass(member.cafe, settings);
  else if (!createdClass.ok) throw new GoogleWalletError("program", createdClass.status);
  const object = await currentObject(member, settings);
  const createdObject = await api("loyaltyObject", "POST", object);
  if (createdObject.status === 409) {
    const updated = await api(`loyaltyObject/${object.id}`, "PATCH", { ...object, heroImage: object.heroImage ?? null });
    if (!updated.ok) throw new GoogleWalletError("card-update", updated.status);
  } else if (!createdObject.ok) throw new GoogleWalletError("card-create", createdObject.status);
  return `https://pay.google.com/gp/v/save/${jwt({ iss: process.env.GOOGLE_WALLET_CLIENT_EMAIL, aud: "google", typ: "savetowallet", iat: Math.floor(Date.now() / 1000), origins: [site.origin], payload: { loyaltyObjects: [{ id: object.id }] } })}`;
}
export type GoogleUpdate = "silent" | "balance" | "redemption";
export async function syncGoogleWalletMember(id: string, intent: GoogleUpdate = "silent"): Promise<boolean> {
  return patchSavedMember(id, true, intent);
}

async function patchSavedMember(id:string, checkRevision:boolean, intent: GoogleUpdate = "silent"): Promise<boolean> {
  if (!googleWalletEnabled()) return false;
  const member = await prisma.customer.findUnique({ where: { id }, include: { cafe: true } });
  if (!member) return false;
  // Do not create passes for customers who have never requested one.
  const object = await currentObject(member, await getWalletNotificationSettings(member.cafeId));
  // Branding refreshes and revision repairs must never produce a customer alert.
  const path = `loyaltyObject/${object.id}`;
  const patch = { ...object, heroImage: object.heroImage ?? null };
  const alert = intent === "balance";
  let response = await api(path, "PATCH", alert ? { ...patch, notifyPreference: "notifyOnUpdate" } : patch);
  if (alert && (response.status === 400 || response.status === 429)) {
    response = await api(path, "PATCH", patch);
  }
  if (!response.ok && response.status !== 404) throw new GoogleWalletError("balance-sync", response.status);
  // Milestones and birthday gifts can be redeemed without changing the balance.
  if (response.ok && intent === "redemption") {
    try {
      await sendGoogleWalletMessage(id, "reward-" + randomUUID(), member.cafe.name, "Your reward was redeemed.");
    } catch {
      console.warn("Google Wallet redemption alert failed after pass sync.");
    }
  }
  // A slower earlier PATCH can land after a second tier switch. Repair once
  // from committed state, without creating an object or sending another alert.
  if (response.ok && checkRevision && member.cafe.loyaltyMode === "HYBRID") {
    const latest = await prisma.customer.findUnique({where:{id},select:{updatedAt:true}});
    if (latest && latest.updatedAt > member.updatedAt) return patchSavedMember(id, false);
  }
  return response.ok;
}

export async function googleWalletSavedObjects(slug: string) {
  const ids = new Set<string>();
  if (!googleWalletEnabled() || process.env.GOOGLE_WALLET_CAMPAIGNS_ENABLED !== "true") return ids;
  let pageToken = "";
  for (let page = 0; page < 100; page++) {
    const query = new URLSearchParams({classId: classId(slug), maxResults: "200"});
    if (pageToken) query.set("token", pageToken);
    const response = await api(`loyaltyObject?${query}`, "GET");
    if (response.status === 404 && !pageToken) return ids;
    if (!response.ok) throw new GoogleWalletError("audience-list", response.status);
    const data = await response.json();
    for (const object of data.resources ?? []) if (object.hasUsers === true && typeof object.id === "string") ids.add(object.id);
    pageToken = data.pagination?.nextPageToken ?? "";
    if (!pageToken) return ids;
  }
  throw new GoogleWalletError("audience-pagination");
}
export const googleWalletObjectId = objectId;

export async function sendGooglePharmacyUpdate(id: string, noticeId: string, business: string, customMessage?: string) {
  if (!googleWalletEnabled()) return "disabled";
  const response = await api(`loyaltyObject/${objectId(id)}`, "GET");
  if (response.status === 404) return "no-pass";
  if (!response.ok) throw new GoogleWalletError("pharmacy-audience", response.status);
  const object = await response.json();
  if (object.hasUsers !== true) return "no-pass";
  if (object.messages?.some((message: { id?: string }) => message.id === noticeId)) return "sent";
  const delivered = await api(`loyaltyObject/${objectId(id)}/addMessage`, "POST", {
    message: { id: noticeId, header: business, body: customMessage?.trim() || "Please contact the pharmacy for a private update about your visit.", messageType: "TEXT_AND_NOTIFY" },
  });
  if (!delivered.ok) throw new GoogleWalletError("pharmacy-message", delivered.status);
  return "sent";
}
