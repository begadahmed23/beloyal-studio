import { createPrivatePharmacyApplePass, findPrivatePharmacyPass, isPharmacyAppleSerial, privateWalletPassResponse } from "@/lib/pharmacy/apple";
import { getWalletNotificationSettings } from "@/lib/wallet/notification-settings";
import { getWalletMessage } from "@/lib/wallet/messages";
import { isGourmeal } from "@/lib/business/gourmeal";
import { hasPharmacyWalletConsent } from "@/lib/pharmacy/consent";
import { notifyWalletMember } from "@/lib/wallet/updates";
import { expeditePharmacyAppleJobs, runDueStaffReminders } from "@/lib/pharmacy/wallet-jobs";
import { after, NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { applyPublicRateLimit, publicApiRateLimiters } from "@/lib/public-api-security";
import { createAppleWalletPass } from "@/lib/wallet/apple";
import { validWalletAuth, walletPassTypeAvailable, walletPassTypeForBusiness, walletUpdatesEnabled } from "@/lib/wallet/config";
import { deviceKey, walletRedis, registerWalletDevice, unregisterWalletDevice } from "@/lib/wallet/updates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const reply = (status: number) => new NextResponse(null, { status, headers });
const identifier = (value: string) => /^[a-z0-9_-]{1,200}$/i.test(value);
// Discover the new pass artwork and credit on already installed passes.
const PASS_DESIGN_VERSION = Date.UTC(2026, 10, 23, 19, 48);
function designVersion(slug: string) {
  if (slug === "point") return Date.UTC(2026, 11, 31, 13, 41);
  if (slug === "rony-el-soury") return Date.UTC(2026, 11, 30, 10, 7);
  if (slug === "oja") return Date.UTC(2026, 11, 16, 21, 45);
  if (slug === "mr-louran") return Date.UTC(2026, 11, 10, 19, 42);
  if (isGourmeal({ slug })) return Date.UTC(2026, 10, 26, 10, 44);
  if (slug === "firey-nash") return Date.UTC(2026, 10, 24, 14);
  return PASS_DESIGN_VERSION;
}
const select = { id: true, publicToken: true, memberNumber: true, name: true, stamps: true, marketingConsentAt: true, pointsBalance: true,
    pointsTransactions: { select: { kind: true }, orderBy: { createdAt: "desc" as const }, take: 1 },
  milestoneUsed: true, rewardEarnedAt: true, updatedAt: true, pharmacyAppleReplacedAt: true,
  cafe: { select: { id: true, name: true, slug: true, logoUrl: true, theme: true, businessType: true, loyaltyMode: true,
    milestoneAt: true, milestoneLabel: true, milestoneReward: true, rewardTarget: true, rewardName: true, primaryColor: true, secondaryColor: true, backgroundColor: true, updatedAt: true } } } as const;

async function handler(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  try {
    if (!walletUpdatesEnabled()) return reply(503);
    const limited = await applyPublicRateLimit(request, publicApiRateLimiters.card, "wallet-service");
    if (limited) return limited;
    const { path } = await context.params;
    const method = request.method;
    // Wallet diagnostics may contain bearer tokens. Discard without logging the body.
    if (path.length === 1 && path[0] === "log" && method === "POST") return reply(200);
    const registering = path.length === 5 && path[0] === "devices" && path[2] === "registrations";
    const listing = path.length === 4 && path[0] === "devices" && path[2] === "registrations";
    const downloading = path.length === 3 && path[0] === "passes";
    const type = downloading ? path[1] : path[3];
    if ((!registering && !listing && !downloading) || !walletPassTypeAvailable(type)) return reply(404);
    if (listing) {
      if (method !== "GET" || !identifier(path[1])) return reply(400);
      // Per Apple's protocol this endpoint uses the opaque device ID, not ApplePass auth.
      const ids = await walletRedis().smembers<string[]>(deviceKey(path[1], type));
      if (!ids.length) return reply(204);
      const since = request.nextUrl.searchParams.get("passesUpdatedSince");
      if (since && !/^\d{1,16}$/.test(since)) return reply(400);
      const pharmacyPasses = await Promise.all(ids.filter(isPharmacyAppleSerial).map(id => findPrivatePharmacyPass(id, type)));
      const registered = await prisma.customer.findMany({ where: { id: { in: ids }, cafe: { isActive: true } },
        select: { id: true, updatedAt: true, pharmacyAppleReplacedAt: true, cafe: { select: { slug: true, updatedAt: true } } } });
      const members = registered.filter(member => walletPassTypeForBusiness(type, member.cafe.slug));
      const messageVersions = new Map(await Promise.all(members.map(async (member) => [member.id, (await getWalletMessage(member.id))?.updatedAt ?? 0] as const)));
      const version = (member: typeof members[number]) => Math.max(designVersion(member.cafe.slug), member.updatedAt.getTime(), member.pharmacyAppleReplacedAt?.getTime() ?? 0, member.cafe.updatedAt.getTime(), messageVersions.get(member.id) ?? 0);
      const versions = members.map(member => ({ serial: member.id, version: version(member) }));
      for (const pass of pharmacyPasses) if (pass) versions.push({ serial: pass.serial, version: pass.version });
      const changed = versions.filter(pass => !since || pass.version > Number(since));
      if (!changed.length) return reply(204);
      return NextResponse.json({ serialNumbers: changed.map(pass => pass.serial),
        lastUpdated: String(Math.max(...versions.map(pass => pass.version))) }, { headers });
    }
    const serial = downloading ? path[2] : path[4];
    if (!identifier(serial) || (registering && !identifier(path[1]))) return reply(400);
    if (!validWalletAuth(serial, request.headers.get("authorization"), type)) return reply(401);
    const isPrivatePharmacy = isPharmacyAppleSerial(serial);
    const privatePass = isPrivatePharmacy ? await findPrivatePharmacyPass(serial, type, prisma, registering && method === "POST") : null;
    const member = isPrivatePharmacy ? null : await prisma.customer.findFirst({ where: { id: serial, cafe: { isActive: true } }, select });
    if (!privatePass && (!member || !walletPassTypeForBusiness(type, member.cafe.slug))) return reply(404);
    if (registering) {
      if (method === "DELETE") { await unregisterWalletDevice(path[1], serial, type); return reply(200); }
      if (method !== "POST") return reply(405);
      if (Number(request.headers.get("content-length") || 0) > 2048) return reply(413);
      // Read with a byte cap, including chunked requests.
      const reader = request.body?.getReader();
      if (!reader) return reply(400);
      let size = 0;
      const chunks: Uint8Array[] = [];
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2048) { await reader.cancel(); return reply(413); }
        chunks.push(value);
      }
      let body: { pushToken?: unknown };
      try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { return reply(400); }
      if (!body || typeof body.pushToken !== "string" || !/^[a-f0-9]{32,256}$/i.test(body.pushToken)) return reply(400);
      const added = await registerWalletDevice(path[1], serial, body.pushToken, type);
      if (privatePass?.kind === "customer") {
        const { cafeId, customerId, customer } = privatePass.pass;
        // A signed registration request confirms the pass has reached Apple Wallet.
        await prisma.pharmacyCustomerPass.updateMany({ where: { serial, claimHash: { not: null } }, data: { claimHash: null, claimUntil: null } });
        if (customer.pharmacyIdentityVerifiedAt && hasPharmacyWalletConsent(customer)) {
          const now = new Date();
          const replaced = await prisma.customer.updateMany({
            where: { id: customerId, cafeId, pharmacyAppleReplacedAt: null, pharmacyConsentWithdrawnAt: null,
              pharmacyConsentVersion: customer.pharmacyConsentVersion,
              pharmacyWalletConsentAt: customer.pharmacyWalletConsentAt,
              pharmacyCustomerPass: { serial, claimHash: null } },
            data: { pharmacyAppleReplacedAt: now },
          });
          if (replaced.count) after(async () => {
            try { await notifyWalletMember(customerId, false, customer.cafe.slug); }
            catch { console.error("Could not send the retired pharmacy card update."); }
          });
        }
        if (added) after(async () => {
          try { await expeditePharmacyAppleJobs(cafeId, customerId); }
          catch { console.error("Pharmacy Apple Wallet registration follow-up failed."); }
        });
      }
      if (added && privatePass?.kind === "staff") after(async () => {
        try { await runDueStaffReminders(privatePass.pass.cafeId); }
        catch { console.error("Pharmacy staff reminder registration follow-up failed."); }
      });
      return reply(added ? 201 : 200);
    }
    if (method !== "GET") return reply(405);
    if (privatePass) {
      const started = Date.now();
      const result = await createPrivatePharmacyApplePass(privatePass, type);
      console.info("Pharmacy Wallet pass rendered", { kind: privatePass.kind, elapsedMs: Date.now() - started });
      return privateWalletPassResponse(result);
    }
    if (!member) return reply(404);
    const message = await getWalletMessage(member.id);
    const modified = Math.max(designVersion(member.cafe.slug), member.updatedAt.getTime(), member.cafe.updatedAt.getTime(), message?.updatedAt ?? 0);
    // Authenticated Wallet pass downloads always return the freshly generated
    // .pkpass. A stale If-Modified-Since value must never leave an old reward
    // on an installed card after a settings change.
    // The device registration endpoint handles delta discovery separately.
    const pass = await createAppleWalletPass(member, message, await getWalletNotificationSettings(member.cafe.id), type, undefined,
      member.cafe.businessType === "PHARMACY" ? member.pharmacyAppleReplacedAt : undefined);
    console.info("Wallet updated pass served", { messageVersion: message?.updatedAt ?? null });
    return new NextResponse(new Uint8Array(pass), { headers: { ...headers,
      "Content-Type": "application/vnd.apple.pkpass", "Last-Modified": new Date(modified).toUTCString() } });
  } catch {
    console.error("Wallet web service request failed.");
    return reply(500);
  }
}
export const GET = handler;
export const POST = handler;
export const DELETE = handler;
