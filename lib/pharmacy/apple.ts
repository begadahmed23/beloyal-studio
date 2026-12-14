import { staffPrefix, findPrivatePharmacyPass } from "./apple-records";
import { ALMA_CAFE_ID } from "./alma";
export { isPharmacyAppleSerial, findPrivatePharmacyPass } from "./apple-records";
import { randomUUID } from "node:crypto";
import { createWalletEnrollment, hashWalletSignupClaim, hashWalletPairingCode, walletPairingCode, walletSignupEnrollmentSeconds } from "./wallet-enrollment";
import { PKPass } from "passkit-generator";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createAppleWalletPass } from "@/lib/wallet/apple";
import { renderPharmacyWalletIcon } from "@/lib/wallet/pharmacy-artwork";
import { pharmacyWalletServiceUrl, businessWalletPassType, walletAuthToken, walletCredential, walletKeyPassphrase, walletUpdatesEnabled } from "@/lib/wallet/config";
import { pharmacyNamedAppleEnabled } from "./config";
import { getWalletNotificationSettings } from "@/lib/wallet/notification-settings";
import { DEFAULT_WALLET_NOTIFICATIONS, DEFAULT_PHARMACY_MESSAGES, pharmacyCustomerMessage } from "@/lib/wallet/notification-text";
import { getWalletMessage } from "@/lib/wallet/messages";
import { hasPharmacyWalletConsent } from "./consent";
import { consentFields, decryptMedication, pharmacyAudit, PharmacyError } from "./medications";

export async function pairCustomerWallet(scope: { cafeId: string; customerId: string }, actorId: string, code: string) {
  const enrollment = createWalletEnrollment(code);
  await prisma.$transaction(async db => {
    const customer = await db.customer.findUnique({
      where: { cafeId_id: { cafeId: scope.cafeId, id: scope.customerId } },
      select: { ...consentFields, cafe: { select: { slug: true, businessType: true } }, publicToken: true, pharmacyAppleReplacedAt: true },
    });
    if (!customer?.publicToken || customer.cafe.businessType !== "PHARMACY" ||
      (!customer.pharmacyAppleReplacedAt && (!customer.pharmacyIdentityVerifiedAt || !hasPharmacyWalletConsent(customer))) ||
      !pharmacyNamedAppleEnabled(customer.cafe.slug) || !walletUpdatesEnabled()) {
      throw new PharmacyError("A verified Wallet pass is unavailable for this customer.", 403);
    }
    const existing = await db.pharmacyCustomerPass.findUnique({
      where: { cafeId_customerId: scope }, select: { claimHash: true },
    });
    if (existing?.claimHash === null) throw new PharmacyError("This member has already downloaded their verified Wallet card.", 409);
    try {
      await db.pharmacyCustomerPass.upsert({
        where: { cafeId_customerId: scope },
        create: { ...scope, ...enrollment.pass },
        update: { claimHash: enrollment.pass.claimHash, claimUntil: enrollment.pass.claimUntil },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new PharmacyError("That Wallet code is already in use. Ask the customer to get a new code.", 409);
      }
      throw error;
    }
    await pharmacyAudit(db, scope.cafeId, actorId, "CUSTOMER_PASS_ISSUED", scope.customerId);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function redeemCustomerWalletClaim(token: string, enrollment: { publicToken: string } | "pairing") {
  if (!/^[a-f0-9]{64}$/.test(token) || !walletUpdatesEnabled()) return null;
  const claimHash = enrollment === "pairing" ? hashWalletPairingCode(walletPairingCode(token)) : hashWalletSignupClaim(token);
  return prisma.$transaction(async db => {
    const claim = await db.pharmacyCustomerPass.findUnique({
      where: { claimHash }, select: { serial: true, cafeId: true, customerId: true },
    });
    if (!claim) return null;
    const pass = await findPrivatePharmacyPass(claim.serial, undefined, db, true);
    if (!pass || pass.kind !== "customer") return null;
    const { customer } = pass.pass;
    if (enrollment !== "pairing" && customer.publicToken !== enrollment.publicToken) return null;
    if (!customer.pharmacyAppleReplacedAt &&
      (!customer.pharmacyIdentityVerifiedAt || !hasPharmacyWalletConsent(customer))) return null;
    // Keep the signup browser authorized until Wallet confirms registration.
    // Legacy pairing claims remain single-use. The secret never appears in a URL.
    const result = await db.pharmacyCustomerPass.updateMany({
      where: { serial: claim.serial, claimHash, claimUntil: { gt: new Date() } },
      data: enrollment === "pairing" ? { claimHash: null, claimUntil: null } :
        { claimUntil: new Date(Date.now() + walletSignupEnrollmentSeconds * 1000) },
    });
    if (!result.count) return null;
    await pharmacyAudit(db, claim.cafeId, "customer-wallet", "CUSTOMER_PASS_CLAIMED", claim.customerId);
    return createPrivatePharmacyApplePass(pass, undefined, db, false);
  }, { timeout: 10_000 });
}

export async function getStaffWalletPass(cafeId: string, ownerId: string) {
  const create = { cafeId, ownerId, serial: `${staffPrefix}${randomUUID()}` };
  const existing = await prisma.pharmacyStaffPass.findUnique({ where: { cafeId } });
  if (existing?.ownerId === ownerId) return existing.serial;
  const result = await prisma.pharmacyStaffPass.upsert({
    where: { cafeId }, create, update: { ownerId, serial: create.serial, noticeId: null },
  });
  await pharmacyAudit(prisma, cafeId, ownerId, "STAFF_PASS_ISSUED");
  return result.serial;
}

export function staffPharmacyNotice(noticeId: string, text?: string) {
  // A stable reference lets Apple see a changed field for different reminders.
  return `${text?.trim() || DEFAULT_PHARMACY_MESSAGES.pharmacyStaffReminder} Ref ${noticeId.slice(0, 8)}`;
}

export async function createPrivatePharmacyApplePass(
  entry: NonNullable<Awaited<ReturnType<typeof findPrivatePharmacyPass>>>,
  type?: string,
  db: Prisma.TransactionClient = prisma,
  includeMedicationNotice = true,
) {
  const business = entry.kind === "customer" ? entry.pass.customer.cafe : entry.pass.cafe;
  const passType = type ?? businessWalletPassType(business.slug) ?? process.env.APPLE_WALLET_PASS_TYPE_ID!;
  const settingsPromise = getWalletNotificationSettings(business.id).catch(() => undefined).then(value => value ?? DEFAULT_WALLET_NOTIFICATIONS);
  if (entry.kind === "customer") {
    const { customer, cafeId, customerId, noticeIds } = entry.pass;
    const member = { ...customer, publicToken: customer.publicToken! };
    const campaignPromise = customer.marketingConsentAt && !customer.marketingWithdrawnAt ? getWalletMessage(entry.serial).catch(() => null) : Promise.resolve(null);
    if (!customer.pharmacyIdentityVerifiedAt || !hasPharmacyWalletConsent(customer)) {
      const [settings, campaign] = await Promise.all([settingsPromise, campaignPromise]);
      return createAppleWalletPass(member, campaign, settings, passType, { serial: entry.serial });
    }
    const [settings, campaign, missing, recurring] = await Promise.all([
      settingsPromise, campaignPromise,
      db.pharmacyMissingMedication.findMany({
        where: { cafeId, customerId, resolvedAt: null },
        select: { id: true, medicationId: true, encryptedName: true, recordedAt: true }, orderBy: [{ recordedAt: "asc" }, { id: "asc" }],
      }),
      db.pharmacyMedication.findMany({
        where: { cafeId, customerId, archivedAt: null },
        select: { id: true, encryptedName: true }, orderBy: { id: "asc" },
      }),
    ]);
    const monthlyMedications = recurring.map(row => decryptMedication(row.encryptedName, { cafeId, customerId, id: row.id }));
    const missingItems = missing.map(row => ({
      id: row.id, name: decryptMedication(row.encryptedName, { cafeId, customerId, id: row.medicationId }),
    }));
    const notifyIds = new Set(noticeIds);
    const names = includeMedicationNotice && missingItems.some(item => notifyIds.has(item.id))
      ? missingItems.map(item => item.name) : [];
    const notice = names.length ? pharmacyCustomerMessage(settings, names) : undefined;
    // The stamp is inserted before missing items in the same checkout. A later
    // transaction should announce its own progress, without repeating old names.
    const latestMissing = missing.at(-1);
    const priorNotice = cafeId === ALMA_CAFE_ID && notice && latestMissing
      ? Boolean(await db.stampTransaction.findFirst({
          where: { cafeId, customerId, type: { in: ["ADD", "REDEEM"] }, createdAt: { gt: latestMissing.recordedAt } },
          select: { id: true },
        }))
      : false;
    // Retain required audit writes; overlap them with rendering, and await
    // every audit before releasing the signed pass.
    const [pass] = await Promise.all([
      createAppleWalletPass(member, campaign, settings, passType, { serial: entry.serial, notice, priorNotice, monthlyMedications, missingMedications: missingItems.map(item => item.name) }),
      monthlyMedications.length ? pharmacyAudit(db, cafeId, "customer-wallet", "MONTHLY_MEDICATION_LIST_SERVED", customerId) : Promise.resolve(),
      names.length ? pharmacyAudit(db, cafeId, "customer-wallet", "MEDICATION_NOTICE_SERVED", customerId) : Promise.resolve(),
    ]);
    return pass;
  }

  const [settings, icon, icon1x, icon2x, signerCert, signerKey, wwdr] = await Promise.all([
    settingsPromise, renderPharmacyWalletIcon(87), renderPharmacyWalletIcon(29), renderPharmacyWalletIcon(58),
    walletCredential("CERT", passType), walletCredential("KEY", passType), walletCredential("WWDR"),
  ]);
  const pass = new PKPass(
    { "icon.png": icon1x, "icon@2x.png": icon2x, "icon@3x.png": icon },
    { signerCert, signerKey, wwdr, signerKeyPassphrase: walletKeyPassphrase(passType) },
    {
      serialNumber: entry.serial, passTypeIdentifier: passType, teamIdentifier: process.env.APPLE_WALLET_TEAM_ID!,
      description: "BeLoyal Pharmacy Staff", organizationName: "BeLoyal", logoText: "Pharmacy Staff", sharingProhibited: true,
      webServiceURL: pharmacyWalletServiceUrl(),
      authenticationToken: walletAuthToken(entry.serial, passType),
      backgroundColor: "rgb(101,30,53)", foregroundColor: "rgb(255,246,231)", labelColor: "rgb(245,213,155)",
    },
  );
  pass.type = "generic";
  pass.primaryFields.push({ key: "business", label: "PHARMACY", value: business.name });
  pass.backFields.push({
    key: "pharmacy-reminder", label: "STAFF REMINDER",
    value: entry.pass.noticeId ? staffPharmacyNotice(entry.pass.noticeId, settings.pharmacyStaffReminder) : "Open the dashboard to check pending tasks.",
    changeMessage: "%@",
  });
  pass.backFields.push({ key: "dashboard", label: "Staff dashboard",
    value: new URL("/dashboard/missing-medications", process.env.APPLE_WALLET_SITE_URL!).href });
  return pass.getAsBuffer();
}

export function privateWalletPassResponse(pass: Buffer) {
  return new Response(new Uint8Array(pass), { headers: {
    "Content-Type": "application/vnd.apple.pkpass",
    "Content-Disposition": 'attachment; filename="beloyal-pharmacy.pkpass"',
    "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
  } });
}
