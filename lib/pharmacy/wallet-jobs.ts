import { ALMA_CAFE_ID, ALMA_MEDICATION_DESIGN_VERSION } from "./alma";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import type { PharmacyWalletJob } from "@prisma/client";
import { notifyWalletMember } from "@/lib/wallet/updates";
import { getWalletNotificationSettings } from "@/lib/wallet/notification-settings";
import { pharmacyCustomerMessage } from "@/lib/wallet/notification-text";
import { sendGooglePharmacyUpdate } from "@/lib/wallet/google";
import { walletUpdatesEnabled } from "@/lib/wallet/config";
import { findPrivatePharmacyPass, pharmacyAccountActive } from "./apple-records";
import { pharmacyNamedAppleEnabled, pharmacyProcessingSlugs } from "./config";
import { hasPharmacyConsent, hasPharmacyWalletConsent } from "./consent";
import { consentFields, pharmacyAudit } from "./medications";

const maxAttempts = 20;
const retryDelay = (attempt: number) => Math.min(60, 2 ** Math.min(attempt, 6)) * 60_000;

async function deliver(job: PharmacyWalletJob): Promise<"sent" | "cancel" | "retry"> {
  const scope = { cafeId: job.cafeId, customerId: job.subjectId };
  const customer = await prisma.customer.findUnique({
    where: { cafeId_id: { cafeId: scope.cafeId, id: scope.customerId } },
    select: { ...consentFields, cafe: { select: {
      name: true, slug: true, businessType: true, isActive: true, subscriptionStatus: true, subscriptionEndsAt: true, trialEndsAt: true,
    } } },
  });
  if (!customer || !customer.pharmacyIdentityVerifiedAt || !hasPharmacyConsent(customer) || !pharmacyAccountActive(customer.cafe)) return "cancel";

  if (job.kind !== "STAFF_APPLE" && !hasPharmacyWalletConsent(customer)) return "cancel";
  const unresolved = await prisma.pharmacyMissingMedication.findMany({
    where: { ...scope, id: { in: job.missingIds }, resolvedAt: null },
    select: { id: true },
  });
  if (!unresolved.length) return "cancel";
  if (job.kind === "CUSTOMER_GOOGLE") {
    if (process.env.PHARMACY_GOOGLE_GENERIC_NOTICES !== "true") return "cancel";
    const settings = await getWalletNotificationSettings(job.cafeId).catch(() => undefined);
    const result = await sendGooglePharmacyUpdate(job.subjectId, job.id, customer.cafe.name, pharmacyCustomerMessage(settings));
    return result === "sent" ? "sent" : result === "disabled" ? "cancel" : "retry";
  }
  if (!walletUpdatesEnabled()) return "retry";
  if (job.kind === "CUSTOMER_APPLE") {
    if (!pharmacyNamedAppleEnabled(customer.cafe.slug)) return "cancel";
    const pass = await prisma.pharmacyCustomerPass.findUnique({ where: { cafeId_customerId: scope } });
    if (!pass || pass.claimHash) return "retry";
    const notices = await prisma.pharmacyMissingMedication.findMany({
      where: { ...scope, resolvedAt: null }, select: { id: true },
    });
    if (!notices.length) return "cancel";
    const noticeIds = notices.map(row => row.id).sort();
    if (noticeIds.join(",") !== [...pass.noticeIds].sort().join(",")) {
      const updated = await prisma.pharmacyCustomerPass.updateMany({
        where: { serial: pass.serial, updatedAt: pass.updatedAt, claimHash: null }, data: { noticeIds },
      });
      if (!updated.count) return "retry";
    }
    const result = await notifyWalletMember(pass.serial, false, customer.cafe.slug);
    return result?.accepted ? "sent" : "retry";
  }

  if (job.kind !== "STAFF_APPLE") return "cancel";
  const staff = await prisma.pharmacyStaffPass.findUnique({ where: { cafeId: job.cafeId }, select: { serial: true } });
  if (!staff) return "retry";
  const pass = await findPrivatePharmacyPass(staff.serial);
  if (!pass || pass.kind !== "staff") return "retry";
  // Wait for the previous notice's push attempt to finish before changing the pass.
  if (pass.pass.noticeId && pass.pass.noticeId !== job.id) {
    const previous = await prisma.pharmacyWalletJob.findUnique({ where: { id: pass.pass.noticeId },
      select: { nextRunAt: true, completedAt: true, cancelledAt: true, attempts: true } });
    if (previous && !previous.completedAt && !previous.cancelledAt && previous.attempts < maxAttempts &&
      previous.nextRunAt <= new Date(Date.now() + 120_000)) return "retry";
  }
  if (pass.pass.noticeId !== job.id) {
    const changed = await prisma.pharmacyStaffPass.updateMany({
      where: { serial: staff.serial, updatedAt: pass.pass.updatedAt }, data: { noticeId: job.id },
    });
    if (!changed.count) return "retry";
  }
  const result = await notifyWalletMember(staff.serial, false, customer.cafe.slug);
  return result?.accepted ? "sent" : "retry";
}

async function runJob(job: PharmacyWalletJob) {
  const now = new Date();
  // Atomic claim. On process failure the next scheduled run can retry after the lease.
  const claim = await prisma.pharmacyWalletJob.updateMany({
    where: { id: job.id, attempts: job.attempts, completedAt: null, cancelledAt: null, nextRunAt: { lte: now } },
    data: { attempts: { increment: 1 }, nextRunAt: new Date(now.getTime() + retryDelay(job.attempts + 1)) },
  });
  if (!claim.count) return;
  try {
    const status = await deliver(job);
    if (status === "retry") return false;
    await prisma.$transaction(async tx => {
      if (status === "sent" && job.kind === "STAFF_APPLE") await tx.pharmacyMissingMedication.updateMany({
        where: { cafeId: job.cafeId, customerId: job.subjectId, id: { in: job.missingIds }, resolvedAt: null },
        data: { remindedAt: new Date() },
      });
      const update = await tx.pharmacyWalletJob.updateMany({
        where: { id: job.id, attempts: job.attempts + 1, completedAt: null, cancelledAt: null },
        data: status === "sent" ? { completedAt: new Date() } : { cancelledAt: new Date() },
      });
      if (!update.count || status !== "sent") return;
      await pharmacyAudit(tx, job.cafeId, "wallet-worker", `${job.kind}_ACCEPTED`, job.subjectId);
    });
    return status === "sent";
  } catch {
    console.error("Pharmacy Wallet delivery will retry.");
  }
}

export async function runPharmacyWalletJobs(scope?: { cafeId: string; subjectId: string }, refreshSlug?: string) {
  const slugs = pharmacyProcessingSlugs();
  if (!slugs.length) return 0;
  const approved = await prisma.cafe.findMany({
    where: { id: scope?.cafeId, businessType: "PHARMACY", ...(slugs.includes("*") ? {} : { slug: { in: slugs } }) }, select: { id: true },
  });
  const jobs = await prisma.pharmacyWalletJob.findMany({
    where: { cafeId: { in: approved.map(cafe => cafe.id) }, subjectId: scope?.subjectId,
      cancelledAt: null, completedAt: null, attempts: { lt: maxAttempts }, nextRunAt: { lte: new Date() } },
    orderBy: { nextRunAt: "asc" }, take: scope ? 4 : 15,
  });
  // Apple refresh should not wait on Google or the separate staff reminder.
  if (scope && refreshSlug) {
    const appleJobs = jobs.filter(job => job.kind === "CUSTOMER_APPLE");
    const otherJobs = jobs.filter(job => job.kind !== "CUSTOMER_APPLE");
    await Promise.all([
      (async () => {
        const results = await Promise.all(appleJobs.map(runJob));
        if (!results.some(Boolean)) await refreshPrivatePassNow(scope.cafeId, scope.subjectId, refreshSlug);
      })(),
      Promise.all(otherJobs.map(runJob)),
    ]);
  } else await Promise.all(jobs.map(runJob));
  return jobs.length;
}

// Keep the durable job and atomic claim as the source of truth. This short QA
// wake-up is a best-effort acceleration; cron still retries if interrupted.
export async function runDueStaffReminders(cafeId: string, subjectId?: string) {
  const jobs = await prisma.pharmacyWalletJob.findMany({
    where: { cafeId, subjectId, kind: "STAFF_APPLE", completedAt: null, cancelledAt: null,
      attempts: { lt: maxAttempts }, nextRunAt: { lte: new Date() } },
    orderBy: { nextRunAt: "asc" }, take: 10,
  });
  for (const job of jobs) await runJob(job);
}

export function schedulePharmacyWalletJobs(cafeId: string, subjectId: string, refreshSlug?: string, staffDueAt?: Date | null) {
  if (staffDueAt) {
    const delay = Math.max(0, staffDueAt.getTime() - Date.now()) + 250;
    // Only accelerate the temporary one-minute QA interval. Never hold a
    // function open for the normal 24-hour production reminder.
    if (delay <= 65_000) after(async () => {
      try {
        await new Promise<void>(resolve => setTimeout(resolve, delay));
        await runDueStaffReminders(cafeId, subjectId);
      } catch { console.error("Pharmacy staff reminder wake-up failed; scheduler will retry."); }
    });
  }
  after(async () => {
    try { await runPharmacyWalletJobs({ cafeId, subjectId }, refreshSlug); }
    catch { console.error("Immediate pharmacy Wallet delivery failed. Scheduled worker will retry."); }
  });
}

async function refreshPrivatePassNow(cafeId: string, customerId: string, slug: string) {
  if (!pharmacyNamedAppleEnabled(slug) || !walletUpdatesEnabled()) return;
  try {
    const pass = await prisma.pharmacyCustomerPass.findUnique({
      where: { cafeId_customerId: { cafeId, customerId } }, select: { serial: true },
    });
    if (pass) await notifyWalletMember(pass.serial, false, slug);
  } catch { console.error("Pharmacy Wallet refresh failed."); }
}

export function refreshPharmacyPrivatePass(cafeId: string, customerId: string, slug: string) {
  if (!pharmacyNamedAppleEnabled(slug) || !walletUpdatesEnabled()) return;
  after(() => refreshPrivatePassNow(cafeId, customerId, slug));
}

export async function expeditePharmacyAppleJobs(cafeId: string, customerId: string) {
  await prisma.pharmacyWalletJob.updateMany({
    where: { cafeId, subjectId: customerId, kind: "CUSTOMER_APPLE", completedAt: null,
      cancelledAt: null, nextRunAt: { gt: new Date() } },
    data: { nextRunAt: new Date() },
  });
  await runPharmacyWalletJobs({ cafeId, subjectId: customerId });
}

// Refresh existing private passes in bounded batches using only pass metadata.
// A later medication edit already triggers its own immediate Wallet refresh.
export async function refreshAlmaMedicationDesign() {
  if (!walletUpdatesEnabled() || !pharmacyNamedAppleEnabled("alma-pharmacy")) return;
  const version = new Date(ALMA_MEDICATION_DESIGN_VERSION);
  const passes = await prisma.pharmacyCustomerPass.findMany({
    where: { cafeId: ALMA_CAFE_ID, claimHash: null, updatedAt: { lt: version } },
    select: { serial: true, updatedAt: true }, orderBy: { updatedAt: "asc" }, take: 5,
  });
  await Promise.all(passes.map(async pass => {
    const result = await notifyWalletMember(pass.serial, false, "alma-pharmacy");
    if (result?.failed) return;
    await prisma.pharmacyCustomerPass.updateMany({
      where: { cafeId: ALMA_CAFE_ID, serial: pass.serial, updatedAt: pass.updatedAt },
      data: { updatedAt: version },
    });
  }));
}
