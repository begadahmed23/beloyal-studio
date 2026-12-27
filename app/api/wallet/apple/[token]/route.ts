import { redeemCustomerWalletClaim, findPrivatePharmacyPass, createPrivatePharmacyApplePass } from "@/lib/pharmacy/apple";
import { createWalletEnrollment, hashWalletHandoff, walletEnrollmentCookie, walletSignupEnrollmentSeconds } from "@/lib/pharmacy/wallet-enrollment";
import { getWalletNotificationSettings } from "@/lib/wallet/notification-settings";
import { getWalletMessage } from "@/lib/wallet/messages";
import { walletUpdatesEnabled, walletPassTypesForBusiness } from "@/lib/wallet/config";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { passKey, walletRedis } from "@/lib/wallet/updates";
import { pharmacyAudit } from "@/lib/pharmacy/medications";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { applyPublicRateLimit, publicApiRateLimiters } from "@/lib/public-api-security";
import { appleWalletEnabled, createAppleWalletPass } from "@/lib/wallet/apple";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };

export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    if (!appleWalletEnabled()) return NextResponse.json({ message: "Apple Wallet is not available yet." }, { status: 503, headers });
    const limited = await applyPublicRateLimit(request, publicApiRateLimiters.card, "apple-wallet");
    if (limited) return limited;
    const { token } = await context.params;
    if (!/^[a-f0-9]{48}$/i.test(token)) return NextResponse.json({ message: "Card not found." }, { status: 404, headers });
    const member = await prisma.customer.findFirst({
      where: { publicToken: token, cafe: { isActive: true } },
      select: { id: true, publicToken: true, memberNumber: true, name: true, stamps: true, marketingConsentAt: true, pointsBalance: true,
    pointsTransactions: { select: { kind: true }, orderBy: { createdAt: "desc" as const }, take: 1 }, milestoneUsed: true, rewardEarnedAt: true, updatedAt: true, pharmacyAppleReplacedAt: true,
        cafe: { select: { id: true, name: true, slug: true, logoUrl: true, theme: true, businessType: true, loyaltyMode: true, milestoneAt: true, milestoneLabel: true, milestoneReward: true, rewardTarget: true, rewardName: true, updatedAt: true, primaryColor: true, secondaryColor: true, backgroundColor: true } } },
    });
    if (!member) return NextResponse.json({ message: "Card not found." }, { status: 404, headers });
    if (member.cafe.businessType === "PHARMACY" && member.pharmacyAppleReplacedAt) {
      const cookie = walletEnrollmentCookie(token);
      const claim = request.cookies.get(cookie)?.value;
      const verified = claim ? await redeemCustomerWalletClaim(claim, { publicToken: token }) : null;
      if (verified) {
        const response = new NextResponse(new Uint8Array(verified), { headers: { ...headers,
          "Content-Type": "application/vnd.apple.pkpass",
          "Content-Disposition": 'attachment; filename="BeLoyal.pkpass"' } });
        response.cookies.set(cookie, claim!, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: walletSignupEnrollmentSeconds });
        return response;
      }
      return NextResponse.json({ message: "If your card is not in Apple Wallet, ask the pharmacy to verify this device so you can finish adding your existing card. No new registration is needed." }, { status: 409, headers });
    }
    const [message, notificationSettings] = walletUpdatesEnabled() ? await Promise.all([getWalletMessage(member.id), getWalletNotificationSettings(member.cafe.id)]) : [null, undefined];
    const pass = await createAppleWalletPass(member, message, notificationSettings);
    return new NextResponse(new Uint8Array(pass), { headers: { ...headers,
      "Content-Type": "application/vnd.apple.pkpass",
      "Content-Disposition": 'attachment; filename="BeLoyal.pkpass"' } });
  } catch {
    // Never log signing material or bearer card tokens.
    console.error("Apple Wallet pass generation failed.");
    return NextResponse.json({ message: "Could not create your Wallet card. Please try again." }, { status: 500, headers });
  }
}

 // Recovery is restricted to an authenticated administrator of this pharmacy, on
 // the same browser as the intended installation. A public loyalty token alone
 // never authorizes a download containing medication information.
 export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
   try {
     if (request.headers.get("origin") !== request.nextUrl.origin || !walletUpdatesEnabled()) {
       return NextResponse.json({ message: "Wallet recovery unavailable." }, { status: 403, headers });
     }
     const limited = await applyPublicRateLimit(request, publicApiRateLimiters.card, "pharmacy-wallet-recovery");
     if (limited) return limited;
     const { token } = await context.params;
     if (!/^[a-f0-9]{48}$/i.test(token)) return NextResponse.json({ message: "Card not found." }, { status: 404, headers });
     // Claim the private invitation only on an explicit Wallet button tap.
     if (request.headers.get("content-type")?.startsWith("application/json")) {
       if (Number(request.headers.get("content-length") ?? 0) > 512) return NextResponse.json({ message: "Invalid invitation." }, { status: 400, headers });
       const body = await request.json().catch(() => null);
       const secret = body?.handoff;
       if (typeof secret !== "string" || !/^[a-f0-9]{64}$/.test(secret)) return NextResponse.json({ message: "Invalid invitation." }, { status: 400, headers });
       const oldHash = hashWalletHandoff(secret);
       const enrollment = createWalletEnrollment();
       const buffer = await prisma.$transaction(async db => {
         const record = await db.pharmacyCustomerPass.findUnique({ where: { claimHash: oldHash }, select: { serial: true } });
         if (!record) return null;
         const entry = await findPrivatePharmacyPass(record.serial, undefined, db, true);
         if (!entry || entry.kind !== "customer" || entry.pass.customer.publicToken !== token) return null;
         const changed = await db.pharmacyCustomerPass.updateMany({
           where: { serial: record.serial, claimHash: oldHash, claimUntil: { gt: new Date() } },
           data: { claimHash: enrollment.pass.claimHash, claimUntil: enrollment.pass.claimUntil },
         });
         if (!changed.count) return null;
         await pharmacyAudit(db, entry.pass.cafeId, "customer-wallet", "CUSTOMER_HANDOFF_CLAIMED", entry.pass.customerId);
         return createPrivatePharmacyApplePass(entry, undefined, db, false);
       }, { timeout: 10_000 });
       if (!buffer) return NextResponse.json({ message: "This private invitation has expired or was already used. Ask the pharmacy for help." }, { status: 409, headers });
       const response = new NextResponse(new Uint8Array(buffer), { headers: { ...headers,
         "Content-Type": "application/vnd.apple.pkpass",
         "Content-Disposition": 'attachment; filename="BeLoyal.pkpass"' } });
       response.cookies.set(walletEnrollmentCookie(token), enrollment.secret, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: walletSignupEnrollmentSeconds });
       return response;
     }
     const access = await requireActiveCafe(request.headers);
     if (!access.allowed || access.authData.user.role !== "CAFE_ADMIN" || access.authData.cafe?.businessType !== "PHARMACY") {
       return NextResponse.json({ message: "Ask your pharmacy to verify this device. Your existing account and stamps are safe." }, { status: 403, headers });
     }
     const { cafeId, user, cafe } = access.authData;
     if (!cafeId || !cafe) return NextResponse.json({ message: "Pharmacy unavailable." }, { status: 403, headers });
     const member = await prisma.customer.findFirst({
       where: { cafeId, publicToken: token, pharmacyAppleReplacedAt: { not: null } },
       select: { id: true, pharmacyCustomerPass: { select: { serial: true, claimHash: true } } },
     });
     if (!member?.pharmacyCustomerPass) return NextResponse.json({ message: "Card not found." }, { status: 404, headers });
     const { serial, claimHash } = member.pharmacyCustomerPass;
     const registered = await Promise.all(walletPassTypesForBusiness(cafe.slug).map(type => walletRedis().hlen(passKey(serial, type))));
     if (registered.some(count => count > 0)) return NextResponse.json({ message: "Your existing card is already registered with Apple Wallet." }, { status: 409, headers });
     const enrollment = createWalletEnrollment();
     const buffer = await prisma.$transaction(async db => {
       const entry = await findPrivatePharmacyPass(serial, undefined, db, true);
       if (!entry || entry.kind !== "customer" || entry.pass.cafeId !== cafeId || entry.pass.customerId !== member.id) return null;
       const changed = await db.pharmacyCustomerPass.updateMany({
         where: { serial, claimHash },
         data: { claimHash: enrollment.pass.claimHash, claimUntil: enrollment.pass.claimUntil },
       });
       if (!changed.count) return null;
       await pharmacyAudit(db, cafeId, user.id, "CUSTOMER_PASS_RECOVERY_AUTHORIZED", member.id);
       return createPrivatePharmacyApplePass(entry, undefined, db, false);
     }, { timeout: 10_000 });
     if (!buffer) return NextResponse.json({ message: "Could not recover the card. Try again." }, { status: 409, headers });
     const response = new NextResponse(new Uint8Array(buffer), { headers: { ...headers,
       "Content-Type": "application/vnd.apple.pkpass",
       "Content-Disposition": 'attachment; filename="BeLoyal.pkpass"' } });
     response.cookies.set(walletEnrollmentCookie(token), enrollment.secret, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: walletSignupEnrollmentSeconds });
     return response;
   } catch {
     console.error("Pharmacy Wallet recovery failed.");
     return NextResponse.json({ message: "Could not recover your existing card. Try again." }, { status: 500, headers });
   }
 }
