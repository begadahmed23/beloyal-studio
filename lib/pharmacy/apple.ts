import { createHash, randomBytes, randomUUID } from "node:crypto";
import { PKPass } from "passkit-generator";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createAppleWalletPass } from "@/lib/wallet/apple";
import { renderPharmacyWalletIcon } from "@/lib/wallet/pharmacy-artwork";
import { businessWalletPassType, walletAuthToken, walletCredential, walletKeyPassphrase, walletPassTypeForBusiness, walletUpdatesEnabled } from "@/lib/wallet/config";
import { pharmacyNamedAppleEnabled, pharmacyProcessingEnabled } from "./config";
import { hasPharmacyWalletConsent } from "./consent";
import { consentFields, decryptMedication, pharmacyAudit, PharmacyError } from "./medications";

const customerPrefix = "pharmacy-member-";
const staffPrefix = "pharmacy-staff-";
export const isPharmacyAppleSerial = (id: string) => id.startsWith(customerPrefix) || id.startsWith(staffPrefix);
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

const cafe = {
  id: true, name: true, slug: true, businessType: true, isActive: true,
  subscriptionStatus: true, trialEndsAt: true, subscriptionEndsAt: true,
  theme: true, primaryColor: true, secondaryColor: true, backgroundColor: true,
  logoUrl: true, rewardTarget: true, rewardName: true, updatedAt: true,
} as const;

export function pharmacyAccountActive(business: {
  isActive: boolean; businessType: string; subscriptionStatus: string;
  trialEndsAt: Date | null; subscriptionEndsAt: Date | null; slug: string;
}) {
  const endsAt = business.subscriptionStatus === "TRIAL" ? business.trialEndsAt :
    business.subscriptionStatus === "ACTIVE" ? business.subscriptionEndsAt : null;
  return business.isActive && business.businessType === "PHARMACY" && Boolean(endsAt && endsAt.getTime() > Date.now()) &&
    pharmacyProcessingEnabled(business.slug);
}

const memberFields = {
  ...consentFields, id: true, publicToken: true, memberNumber: true, name: true, stamps: true,
  rewardEarnedAt: true, updatedAt: true, cafe: { select: cafe },
} as const;

export async function findPrivatePharmacyPass(serial: string, type?: string, db: Prisma.TransactionClient = prisma) {
  if (serial.startsWith(customerPrefix)) {
    const pass = await db.pharmacyCustomerPass.findUnique({
      where: { serial }, include: { customer: { select: memberFields } },
    });
    if (!pass || !pass.customer.publicToken || !pass.customer.pharmacyIdentityVerifiedAt || !hasPharmacyWalletConsent(pass.customer) ||
      !pharmacyAccountActive(pass.customer.cafe) || !pharmacyNamedAppleEnabled(pass.customer.cafe.slug) ||
      (type && !walletPassTypeForBusiness(type, pass.customer.cafe.slug))) return null;
    return { kind: "customer" as const, serial, pass, version: Math.max(pass.updatedAt.getTime(),
      pass.customer.updatedAt.getTime(), pass.customer.cafe.updatedAt.getTime()) };
  }
  if (!serial.startsWith(staffPrefix)) return null;
  const pass = await db.pharmacyStaffPass.findUnique({ where: { serial }, include: { cafe: { select: cafe } } });
  if (!pass || !pharmacyAccountActive(pass.cafe) || (type && !walletPassTypeForBusiness(type, pass.cafe.slug))) return null;
  const owner = await db.user.findFirst({
    where: { id: pass.ownerId, cafeId: pass.cafeId, role: "CAFE_ADMIN", isEnabled: true },
    select: { id: true },
  });
  if (!owner) return null;
  return { kind: "staff" as const, serial, pass, version: Math.max(pass.updatedAt.getTime(), pass.cafe.updatedAt.getTime()) };
}

export async function issueCustomerWalletClaim(scope: { cafeId: string; customerId: string }, actorId: string) {
  const token = randomBytes(32).toString("hex");
  await prisma.$transaction(async db => {
    const customer = await db.customer.findUnique({
      where: { cafeId_id: { cafeId: scope.cafeId, id: scope.customerId } },
      select: { ...consentFields, cafe: { select: { slug: true } }, publicToken: true },
    });
    if (!customer?.publicToken || !customer.pharmacyIdentityVerifiedAt || !hasPharmacyWalletConsent(customer) ||
      !pharmacyNamedAppleEnabled(customer.cafe.slug) || !walletUpdatesEnabled()) {
      throw new PharmacyError("A verified Wallet pass is unavailable for this customer.", 403);
    }
    const claim = { claimHash: hash(token), claimUntil: new Date(Date.now() + 600_000) };
    // Issuing a new claim revokes any previously issued copy.
    const create = { ...scope, serial: `${customerPrefix}${randomUUID()}`, ...claim, noticeIds: [] };
    await db.pharmacyCustomerPass.upsert({
      where: { cafeId_customerId: scope },
      create, update: { serial: create.serial, ...claim, noticeIds: [] },
    });
    await pharmacyAudit(db, scope.cafeId, actorId, "CUSTOMER_PASS_ISSUED", scope.customerId);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return token;
}

export async function redeemCustomerWalletClaim(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token) || !walletUpdatesEnabled()) return null;
  return prisma.$transaction(async db => {
    const claim = await db.pharmacyCustomerPass.findUnique({
      where: { claimHash: hash(token) }, select: { serial: true, cafeId: true, customerId: true },
    });
    if (!claim) return null;
    const pass = await findPrivatePharmacyPass(claim.serial, undefined, db);
    if (!pass || pass.kind !== "customer") return null;
    const result = await db.pharmacyCustomerPass.updateMany({
      where: { serial: claim.serial, claimHash: hash(token), claimUntil: { gt: new Date() } },
      data: { claimHash: null, claimUntil: null },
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

export function staffPharmacyNotice(noticeId: string) {
  // A stable reference lets Apple see a changed field for different reminders.
  return `A pharmacy task needs your attention. Open the staff dashboard. Ref ${noticeId.slice(0, 8)}`;
}

export async function createPrivatePharmacyApplePass(
  entry: NonNullable<Awaited<ReturnType<typeof findPrivatePharmacyPass>>>,
  type?: string,
  db: Prisma.TransactionClient = prisma,
  includeMedicationNotice = true,
) {
  const business = entry.kind === "customer" ? entry.pass.customer.cafe : entry.pass.cafe;
  const passType = type ?? businessWalletPassType(business.slug) ?? process.env.APPLE_WALLET_PASS_TYPE_ID!;
  if (entry.kind === "customer") {
    const { customer, cafeId, customerId, noticeIds } = entry.pass;
    const notices = includeMedicationNotice && noticeIds.length ? await db.pharmacyMissingMedication.findMany({
      where: { cafeId, customerId, id: { in: noticeIds }, resolvedAt: null },
      select: { medicationId: true, encryptedName: true }, orderBy: { recordedAt: "asc" },
    }) : [];
    const recurring = await db.pharmacyMedication.findMany({
      where: { cafeId, customerId, archivedAt: null },
      select: { id: true, encryptedName: true }, orderBy: { id: "asc" },
    });
    const monthlyMedications = recurring.map(row => decryptMedication(row.encryptedName, { cafeId, customerId, id: row.id }));
    if (monthlyMedications.length) await pharmacyAudit(db, cafeId, "customer-wallet", "MONTHLY_MEDICATION_LIST_SERVED", customerId);
    const names = notices.map(row => decryptMedication(row.encryptedName, { cafeId, customerId, id: row.medicationId }));
    if (names.length) await pharmacyAudit(db, cafeId, "customer-wallet", "MEDICATION_NOTICE_SERVED", customerId);
    const notice = names.length ? `غير متوفر / Missing: ${names.join(" · ")}` : undefined;
    return createAppleWalletPass({ ...customer, publicToken: customer.publicToken! }, undefined, undefined, passType, { serial: entry.serial, notice, monthlyMedications });
  }

  const icon = await renderPharmacyWalletIcon(87);
  const pass = new PKPass(
    { "icon.png": await renderPharmacyWalletIcon(29), "icon@2x.png": await renderPharmacyWalletIcon(58), "icon@3x.png": icon },
    { signerCert: await walletCredential("CERT", passType), signerKey: await walletCredential("KEY", passType),
      wwdr: await walletCredential("WWDR"), signerKeyPassphrase: walletKeyPassphrase(passType) },
    {
      serialNumber: entry.serial, passTypeIdentifier: passType, teamIdentifier: process.env.APPLE_WALLET_TEAM_ID!,
      description: "BeLoyal Pharmacy Staff", organizationName: "BeLoyal", logoText: "Pharmacy Staff", sharingProhibited: true,
      webServiceURL: process.env.APPLE_WALLET_WEB_SERVICE_URL!.replace(/\/$/, ""),
      authenticationToken: walletAuthToken(entry.serial, passType),
      backgroundColor: "rgb(101,30,53)", foregroundColor: "rgb(255,246,231)", labelColor: "rgb(245,213,155)",
    },
  );
  pass.type = "generic";
  pass.primaryFields.push({ key: "business", label: "PHARMACY", value: business.name });
  pass.backFields.push({
    key: "pharmacy-reminder", label: "STAFF REMINDER",
    value: entry.pass.noticeId ? staffPharmacyNotice(entry.pass.noticeId) : "Open the dashboard to check pending tasks.",
    ...(entry.pass.noticeId ? { changeMessage: "%@" } : {}),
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
