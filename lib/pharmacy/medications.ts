import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hasPharmacyConsent, isEligibleForDirectPharmacyConsent } from "./consent";
import type { PharmacyVisitInput } from "./input";
import { registerMedicationNames } from "./catalogue";
import { PharmacyError } from "./error";

export { PharmacyError } from "./error";

type Scope = { cafeId: string; customerId: string };
type Medication = Scope & { id: string };
// Remind staff after 24 hours.
const staffReminderDelay = 24 * 60 * 60 * 1000;
export const consentFields = {
  pharmacyConsentAt: true, pharmacyWalletConsentAt: true, pharmacyIdentityVerifiedAt: true, pharmacyConsentVersion: true, pharmacyConsentWithdrawnAt: true,
} as const;

function key() {
  const hex = process.env.PHARMACY_ENCRYPTION_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw new Error("Pharmacy encryption is unavailable.");
  return Buffer.from(hex, "hex");
}

function context({ cafeId, customerId, id }: Medication) {
  return Buffer.from(JSON.stringify(["pharmacy-medication-v1", cafeId, customerId, id]));
}

export function encryptMedication(name: string, identity: Medication) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(context(identity));
  const ciphertext = Buffer.concat([cipher.update(name, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptMedication(value: string, identity: Medication) {
  const [version, iv, tag, ciphertext] = value.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext) throw new Error("Invalid medication envelope.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAAD(context(identity));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

function activeMedications(db: Prisma.TransactionClient, scope: Scope) {
  return db.pharmacyMedication.findMany({ where: { ...scope, archivedAt: null }, orderBy: { id: "asc" } });
}

function revision(rows: { id: string; encryptedName: string }[], pending: Set<string>) {
  return createHash("sha256").update(JSON.stringify(rows.map(row => [row.id, row.encryptedName, pending.has(row.id)]))).digest("hex");
}

export async function pharmacyAudit(db: Prisma.TransactionClient, cafeId: string, actorId: string, action: string, subjectId?: string) {
  await db.pharmacyAudit.create({ data: { cafeId, actorId, subjectId, action } });
}

export async function readMedicationProfile(scope: Scope, actorId: string) {
  return prisma.$transaction(async tx => {
    const customer = await tx.customer.findUnique({
      where: { cafeId_id: { cafeId: scope.cafeId, id: scope.customerId } }, select: { ...consentFields, birthday: true },
    });
    if (!customer || !hasPharmacyConsent(customer) || !isEligibleForDirectPharmacyConsent(customer.birthday)) return null;
    const rows = await activeMedications(tx, scope);
    const pending = new Set((await tx.pharmacyMissingMedication.findMany({ where: { ...scope, resolvedAt: null }, select: { medicationId: true } })).map(row => row.medicationId));
    await pharmacyAudit(tx, scope.cafeId, actorId, "PROFILE_READ", scope.customerId);
    return { revision: revision(rows, pending), identityVerified: customer.pharmacyIdentityVerifiedAt !== null, medications: rows.map(row => ({
      id: row.id, name: decryptMedication(row.encryptedName, row), supplied: !pending.has(row.id),
    })) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

async function verifyMedicationAuthorization(tx: Prisma.TransactionClient, scope: Scope, actorId: string,
  profile: Omit<PharmacyVisitInput, "requestId">) {
  const customer = await tx.customer.findUnique({
    where: { cafeId_id: { cafeId: scope.cafeId, id: scope.customerId } }, select: { ...consentFields, birthday: true },
  });
  if (!customer || !hasPharmacyConsent(customer) || !isEligibleForDirectPharmacyConsent(customer.birthday)) {
    throw new PharmacyError("Valid customer medication consent is required.", 403);
  }
  if (customer.pharmacyIdentityVerifiedAt || !profile.medications.length) return;
  if (!profile.identityConfirmed) throw new PharmacyError("Verify the customer’s identity and consent in person before recording medications.", 400);
  await tx.customer.update({
    where: { cafeId_id: { cafeId: scope.cafeId, id: scope.customerId } },
    data: { pharmacyIdentityVerifiedAt: new Date() },
  });
  await pharmacyAudit(tx, scope.cafeId, actorId, "CUSTOMER_IDENTITY_VERIFIED", scope.customerId);
}

async function updateMedicationList(tx: Prisma.TransactionClient, scope: Scope, actorId: string,
  visit: Omit<PharmacyVisitInput, "requestId">, trackSupply: boolean) {
  await verifyMedicationAuthorization(tx, scope, actorId, visit);
  const rows = await activeMedications(tx, scope);
  const pending = new Set((await tx.pharmacyMissingMedication.findMany({ where: { ...scope, resolvedAt: null }, select: { medicationId: true } })).map(row => row.medicationId));
  if (revision(rows, pending) !== visit.revision) throw new PharmacyError("The medication list changed. Reopen the visit and try again.", 409);
  const existing = new Map(rows.map(row => [row.id, row]));
  const retained = new Set(visit.medications.map(item => item.id));
  const now = new Date();
  const reminderDueAt = new Date(now.getTime() + staffReminderDelay);

  for (const row of rows.filter(row => !retained.has(row.id))) {
    await tx.pharmacyMedication.update({ where: { id: row.id }, data: { archivedAt: now } });
    await tx.pharmacyMissingMedication.updateMany({
      where: { ...scope, medicationId: row.id, resolvedAt: null },
      data: { resolvedAt: now, resolution: "REMOVED" },
    });
    await pharmacyAudit(tx, scope.cafeId, actorId, "MEDICATION_REMOVED", scope.customerId);
  }

  const newMissingIds: string[] = [];
  const submittedNames: string[] = [];
  for (const item of visit.medications) {
    const row = item.id ? existing.get(item.id) : undefined;
    if (item.id && !row) throw new PharmacyError("Choose medications from this customer's profile.", 400);
    const identity = { ...scope, id: row?.id ?? randomUUID() };
    const name = item.name.replace(/\s+/gu, " ");
    const changed = !row || name !== decryptMedication(row.encryptedName, row);
    if (changed) submittedNames.push(name);
    const encryptedName = changed ? encryptMedication(name, identity) : row!.encryptedName;
    if (!row) {
      await tx.pharmacyMedication.create({ data: { ...identity, encryptedName } });
      await pharmacyAudit(tx, scope.cafeId, actorId, "MEDICATION_ADDED", scope.customerId);
    } else if (changed) {
      await tx.pharmacyMedication.update({ where: { id: row.id }, data: { encryptedName } });
      await tx.pharmacyMissingMedication.updateMany({
        where: { ...scope, medicationId: row.id, resolvedAt: null }, data: { encryptedName },
      });
      await pharmacyAudit(tx, scope.cafeId, actorId, "MEDICATION_EDITED", scope.customerId);
    }

    if (!trackSupply) continue;
    const missingWhere = { ...scope, medicationId: identity.id, resolvedAt: null };
    if (item.supplied) {
      const { count } = await tx.pharmacyMissingMedication.updateMany({
        where: missingWhere, data: { resolvedAt: now, resolution: "SUPPLIED" },
      });
      if (count) await pharmacyAudit(tx, scope.cafeId, actorId, "MEDICATION_SUPPLIED", scope.customerId);
    } else if (!await tx.pharmacyMissingMedication.findFirst({ where: missingWhere, select: { id: true } })) {
      const missing = await tx.pharmacyMissingMedication.create({
        data: { ...scope, medicationId: identity.id, encryptedName, recordedAt: now, reminderDueAt },
        select: { id: true },
      });
      newMissingIds.push(missing.id);
      await pharmacyAudit(tx, scope.cafeId, actorId, "MEDICATION_MISSING", scope.customerId);
    }
  }

  await registerMedicationNames(tx, scope.cafeId, submittedNames);
  return { newMissingIds, reminderDueAt };
}

export async function editPharmacyProfile(scope: Scope, actorId: string, profile: Omit<PharmacyVisitInput, "requestId">) {
  for (let attempt = 0; ; attempt++) {
    try {
      await prisma.$transaction(async tx => {
        await updateMedicationList(tx, scope, actorId, profile, false);
        await cancelResolvedPharmacyJobs(tx, scope);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034") throw error;
      if (attempt === 2) throw new PharmacyError("The medication list changed. Reopen the profile and try again.", 409);
    }
  }
}

export async function recordPharmacyVisit(tx: Prisma.TransactionClient, scope: Scope, actorId: string, visit: PharmacyVisitInput) {
  const { newMissingIds, reminderDueAt } = await updateMedicationList(tx, scope, actorId, visit, true);
  await tx.pharmacyVisit.create({ data: { ...scope, actorId, requestId: visit.requestId } });
  await pharmacyAudit(tx, scope.cafeId, actorId, "VISIT_RECORDED", scope.customerId);
  await cancelResolvedPharmacyJobs(tx, scope);
  if (newMissingIds.length) {
    await tx.pharmacyWalletJob.create({ data: {
      cafeId: scope.cafeId, subjectId: scope.customerId, missingIds: newMissingIds,
      kind: "STAFF_APPLE", dedupeKey: `staff:${scope.customerId}:${visit.requestId}`, nextRunAt: reminderDueAt,
    } });
  }
  for (const kind of ["CUSTOMER_APPLE", "CUSTOMER_GOOGLE"]) {
    if (!newMissingIds.length) continue;
    await tx.pharmacyWalletJob.create({ data: {
      cafeId: scope.cafeId, subjectId: scope.customerId, missingIds: newMissingIds,
      kind, dedupeKey: `${kind}:${scope.customerId}:${visit.requestId}`,
    } });
  }
  return newMissingIds.length ? reminderDueAt : null;
}

export async function cancelResolvedPharmacyJobs(tx: Prisma.TransactionClient, scope: Scope) {
  await tx.pharmacyCustomerPass.updateMany({ where: scope, data: { updatedAt: new Date() } });
  await tx.$executeRaw`
    UPDATE "PharmacyWalletJob" j SET "cancelledAt" = CURRENT_TIMESTAMP
    WHERE j."cafeId" = ${scope.cafeId} AND j."subjectId" = ${scope.customerId}
    AND j."completedAt" IS NULL AND j."cancelledAt" IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM "PharmacyMissingMedication" m
      WHERE m."cafeId" = j."cafeId" AND m."customerId" = j."subjectId"
      AND m."resolvedAt" IS NULL AND m.id = ANY(j."missingIds")
    )
  `;
}

export async function withdrawPharmacyConsent(scope: Scope, actorId: string) {
  await prisma.$transaction(async tx => {
    await tx.customer.update({
      where: { cafeId_id: { cafeId: scope.cafeId, id: scope.customerId } },
      data: { pharmacyConsentWithdrawnAt: new Date(), pharmacyIdentityVerifiedAt: null },
    });
    await tx.pharmacyMedication.deleteMany({ where: scope });

    await tx.pharmacyCustomerPass.updateMany({ where: scope, data: { noticeIds: [] } });
    await cancelResolvedPharmacyJobs(tx, scope);
    await pharmacyAudit(tx, scope.cafeId, actorId, "CONSENT_WITHDRAWN", scope.customerId);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
