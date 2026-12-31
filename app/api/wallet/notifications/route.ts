import { getRewardName } from "@/lib/business/terminology";
import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/require-auth";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { configuredWalletLocations, DEFAULT_WALLET_NOTIFICATIONS, DEFAULT_PHARMACY_MESSAGES } from "@/lib/wallet/notification-text";
import { getLoyaltyProgressTarget } from "@/lib/business/loyalty-target";
import { getWalletNotificationSettings, saveWalletNotificationSettings } from "@/lib/wallet/notification-settings";
import { googleWalletEnabled, updateGoogleWalletClass } from "@/lib/wallet/google";
import { scheduleBusinessWalletUpdate } from "@/lib/wallet/updates";
export const maxDuration = 120;
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const suffix = z.string().trim().max(100).refine(value => !/[\u0000-\u001f]/.test(value), "Use a single line of text.");
const nearbyText = z.string().max(100)
  .refine(value => !/[<>\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(value), "Use one line of plain text.")
  .transform(value => value.trim());
const nearbyMessage = nearbyText.refine(value => value.length > 0);

async function readBody(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) return { status: 400 } as const;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        return { status: 413 } as const;
      }
      text += decoder.decode(value, { stream: true });
    }
    return { status: 200, body: JSON.parse(text + decoder.decode()) } as const;
  } catch {
    return { status: 400 } as const;
  }
}
const allowedMaps = (u: URL) => u.protocol === "https:" && !u.username && !u.password && !u.port && ["maps.app.goo.gl","goo.gl","www.google.com","maps.google.com","google.com"].includes(u.hostname);
async function resolveMapsLink(link: string) {
 let u = new URL(link);
 for(let i=0;i<5;i++){
  if(!allowedMaps(u)) throw new Error("Use a Google Maps link.");
  const raw=decodeURIComponent(u.href);
  const m=raw.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) ?? (u.searchParams.get("query") ?? u.searchParams.get("q") ?? "").match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/);
  if(m){const latitude=Number(m[1]),longitude=Number(m[2]);if(Math.abs(latitude)<=90&&Math.abs(longitude)<=180)return {latitude,longitude};}
  if(u.hostname!=="maps.app.goo.gl"&&u.hostname!=="goo.gl") break;
  const r=await fetch(u,{redirect:"manual",signal:AbortSignal.timeout(5000)});
  const next=r.headers.get("location"); if(!next)break;u=new URL(next,u);
 }
 throw new Error("Could not find the exact business pin. Open Maps, select the pin and copy its full link.");
}
const schema = z.object({ cafeId: z.string().min(1).max(100), stampSuffix: suffix, rewardSuffix: suffix, resetSuffix: suffix.optional(), pharmacyMissingMessage: suffix.optional(), pharmacyStaffReminder: suffix.optional(), pharmacyGoogleMessage: suffix.optional(),
  pointsMessages: z.object({ PURCHASE: nearbyText.optional(), REDEMPTION: nearbyText.optional(), REFUND: nearbyText.optional() }).strict().optional(),
  nearbyLocations: z.array(z.object({name:z.string().trim().min(1).max(80),mapsUrl:z.string().max(1200).optional(),latitude:z.number().finite().min(-90).max(90).nullable(),longitude:z.number().finite().min(-180).max(180).nullable(),message:nearbyMessage}).strict()).max(10).optional(),
  nearbyEnabled: z.boolean().optional(), nearbyMessage: nearbyMessage.optional(),
  nearbyLatitude: z.number().finite().min(-90).max(90).nullable().optional(),
  nearbyLongitude: z.number().finite().min(-180).max(180).nullable().optional(),
  nearbyMaxDistance: z.number().int().min(50).max(1000).nullable().transform(value => value ?? 150).optional(),
}).strict();
const nearbyMessageSchema = z.object({
  cafeId: z.string().min(1).max(100),
  edits: z.array(z.object({
    index: z.number().int().min(0).max(9),
    name: z.string().min(1).max(80),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    previousMessage: suffix,
    mapsUrl: z.string().trim().min(1).max(1200).optional(),
    previousUrl: z.string().max(1200).optional(),
    message: nearbyMessage,
  }).strict()).min(1).max(10).refine(edits => new Set(edits.map(edit => edit.index)).size === edits.length),
}).strict();

async function handle(request: NextRequest) {
  const auth = await requireAuth(request.headers);
  if (!auth || auth.isCashier || !["CAFE_ADMIN", "SUPER_ADMIN"].includes(auth.user.role)) return json({ message: "Administrator access required." }, 403);
  if (!auth.isSuperAdmin) {
    const access = await requireActiveCafe(request.headers);
    if (!access.allowed) return json({ message: access.message }, access.status);
  }
  const writing = request.method !== "GET";
  if (writing && request.headers.get("origin") !== request.nextUrl.origin) return json({ message: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length") ?? 0) > 16384) return json({ message: "Request too large." }, 413);
  const result = writing ? await readBody(request) : null;
  if (result && result.status !== 200) return json({ message: result.status === 413 ? "Request too large." : "Invalid JSON." }, result.status);
  const body = result?.body;
  const cafeId = body?.cafeId ?? request.nextUrl.searchParams.get("cafeId");
  if (typeof cafeId !== "string" || (!auth.isSuperAdmin && cafeId !== auth.cafeId)) return json({ message: "Business access denied." }, 403);
  const cafe = await prisma.cafe.findFirst({ where: { id: cafeId, isActive: true } });
  if (!cafe) return json({ message: "Active business not found." }, 404);
  const canEditPin = cafe.slug === "point" ||
    (cafe.slug === "rony-el-soury" && cafe.businessType === "WOMENS_SALON") ||
    (["cmy4wd4wq0000l908syn4o27p", "cmy52toda0000l408ra32l0yf"].includes(cafe.id) && cafe.businessType === "BARBERSHOP");
  if (request.method === "PATCH") {
    const parsed = nearbyMessageSchema.safeParse(body);
    if (!parsed.success) return json({ message: "Enter a nearby message of 1–100 characters." }, 400);

    const current = await getWalletNotificationSettings(cafeId);
    const locations = configuredWalletLocations(current);
    const edits = new Map(parsed.data.edits.map(edit => [edit.index, edit]));
    for (const [index, edit] of edits) {
      if (edit.mapsUrl && !canEditPin) return json({message:"Location is managed by BeLoyal Studio."},403);
      const location = locations[index];
      if (!location || (edit.mapsUrl && edit.previousUrl !== (location.mapsUrl ?? "")) || location.name !== edit.name || location.latitude !== edit.latitude ||
        location.longitude !== edit.longitude || location.message.trim() !== edit.previousMessage) {
        return json({ message: "Nearby settings changed. Refresh the page and try again." }, 409);
      }
    }
    if (current && parsed.data.edits.some(edit => edit.mapsUrl || edit.message !== edit.previousMessage)) {
      const pins = new Map<number, {mapsUrl:string; latitude:number; longitude:number}>();
      for (const [index, edit] of edits) {
        if (!edit.mapsUrl) continue;
        if (!current.nearbyLocations) return json({message:"Refresh the branch list."},409);
        try {
          const point = await resolveMapsLink(edit.mapsUrl);
          pins.set(index, {mapsUrl:edit.mapsUrl, ...point});
        } catch {
          return json({message:"Use a Google Maps link with an exact pin."},400);
        }
      }
      const settings = current.nearbyLocations
        ? { ...current, nearbyLocations: locations.map((location, index) => ({
            ...location, ...pins.get(index), message: edits.get(index)?.message ?? location.message,
          })) }
        : { ...current, nearbyMessage: edits.get(0)?.message ?? current.nearbyMessage };
      if (!await saveWalletNotificationSettings(cafeId, settings, cafe.updatedAt)) {
        return json({ message: "Nearby settings changed. Refresh the page and try again." }, 409);
      }
      scheduleBusinessWalletUpdate(cafeId);
    }
  }
  if (request.method === "POST") {
    const parsed = schema.safeParse(body);
    if (!parsed.success) return json({ message: "Use up to 100 characters for each optional message. Only notification messages and nearby settings can be edited here." }, 400);
    if (parsed.data.pointsMessages && cafe.loyaltyMode !== "POINTS") return json({ message: "Points loyalty required." }, 403);
    if (cafe.businessType !== "PHARMACY" && Object.keys(parsed.data).some(key => key.startsWith("pharmacy"))) return json({ message: "Pharmacy messages are pharmacy-only." }, 403);
    if (!auth.isSuperAdmin && Object.keys(parsed.data).some(key => key.startsWith("nearby"))) return json({ message: "Location is managed by BeLoyal Studio." }, 403);
    const current = await getWalletNotificationSettings(cafeId) ?? DEFAULT_WALLET_NOTIFICATIONS;
    const submitted = { ...parsed.data };
    Reflect.deleteProperty(submitted, "cafeId");
    let locations;
    try { if(parsed.data.nearbyLocations) locations=await Promise.all(parsed.data.nearbyLocations.map(async l=>{const point=l.mapsUrl?await resolveMapsLink(l.mapsUrl):l;if(point.latitude==null||point.longitude==null)throw new Error("Add a Google Maps link.");return {...l,latitude:point.latitude,longitude:point.longitude};})); } catch(e){return json({message:e instanceof Error?e.message:"Invalid Maps link."},400);}
    const {nearbyLocations: _locations, ...rest}=submitted;
    void _locations;
    const settings = { ...current, ...rest, ...(locations ? {nearbyLocations:locations}: {}) };
    if (settings.nearbyEnabled && (settings.nearbyLocations ? settings.nearbyLocations.length === 0 : (settings.nearbyLatitude == null || settings.nearbyLongitude == null || !settings.nearbyMessage?.trim()))) return json({ message: "Add your business’s latitude, longitude and nearby message before enabling nearby reminders." }, 400);
    if (!await saveWalletNotificationSettings(cafeId, settings, cafe.updatedAt)) {
      return json({ message: "Wallet settings changed. Refresh the page and try again." }, 409);
    }
    if (auth.isSuperAdmin && Object.keys(parsed.data).some(key => key.startsWith("nearby"))) {
      after(async () => {
        try { await updateGoogleWalletClass(cafe, settings); }
        catch { console.error("Google Wallet location sync failed", { cafeId }); }
      });
      scheduleBusinessWalletUpdate(cafeId);
    }
  }
  return json({ canEditPin, points: cafe.loyaltyMode === "POINTS", firey: cafe.slug === "firey-nash",
    pharmacyGoogleNoticesEnabled: cafe.businessType === "PHARMACY" && process.env.PHARMACY_GOOGLE_GENERIC_NOTICES === "true" && googleWalletEnabled(), settings: { ...(cafe.businessType === "PHARMACY" ? DEFAULT_PHARMACY_MESSAGES : {}), ...(await getWalletNotificationSettings(cafeId) ?? DEFAULT_WALLET_NOTIFICATIONS) }, rewardName: getRewardName(cafe), target: getLoyaltyProgressTarget(cafe) });
}
async function respond(request: NextRequest) {
  try { return await handle(request); }
  catch { return json({ message: "Could not load or save Wallet notification settings. Try again." }, 500); }
}
export const GET = respond;
export const POST = respond;
export const PATCH = respond;
