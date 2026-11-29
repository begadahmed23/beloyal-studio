-- AlterEnum
ALTER TYPE "BusinessType" ADD VALUE 'PHARMACY';

-- AlterTable
ALTER TABLE "Cafe" ADD COLUMN     "pharmacyCashiersPerBranch" INTEGER;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "pharmacyConsentAt" TIMESTAMP(3),
ADD COLUMN     "pharmacyConsentVersion" TEXT,
ADD COLUMN     "pharmacyConsentWithdrawnAt" TIMESTAMP(3),
ADD COLUMN     "pharmacyIdentityVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "pharmacyWalletConsentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PharmacyMedication" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "encryptedName" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "PharmacyMedication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyMissingMedication" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "encryptedName" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolution" TEXT,
    "reminderDueAt" TIMESTAMP(3) NOT NULL,
    "remindedAt" TIMESTAMP(3),

    CONSTRAINT "PharmacyMissingMedication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyVisit" (
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "requestId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PharmacyVisit_pkey" PRIMARY KEY ("cafeId","customerId","requestId")
);

-- CreateTable
CREATE TABLE "PharmacyAudit" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "subjectId" TEXT,
    "action" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PharmacyAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyWalletJob" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "missingIds" TEXT[],
    "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "PharmacyWalletJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyStaffPass" (
    "serial" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "noticeId" TEXT,

    CONSTRAINT "PharmacyStaffPass_pkey" PRIMARY KEY ("serial")
);

-- CreateTable
CREATE TABLE "PharmacyCustomerPass" (
    "serial" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "claimHash" TEXT,
    "claimUntil" TIMESTAMP(3),
    "noticeIds" TEXT[],

    CONSTRAINT "PharmacyCustomerPass_pkey" PRIMARY KEY ("serial")
);

-- CreateIndex
CREATE INDEX "PharmacyMedication_cafeId_customerId_archivedAt_idx" ON "PharmacyMedication"("cafeId", "customerId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyMedication_cafeId_customerId_id_key" ON "PharmacyMedication"("cafeId", "customerId", "id");

-- CreateIndex
CREATE INDEX "PharmacyMissingMedication_cafeId_resolvedAt_recordedAt_idx" ON "PharmacyMissingMedication"("cafeId", "resolvedAt", "recordedAt");

-- CreateIndex
CREATE INDEX "PharmacyMissingMedication_resolvedAt_remindedAt_reminderDue_idx" ON "PharmacyMissingMedication"("resolvedAt", "remindedAt", "reminderDueAt");

-- CreateIndex
CREATE INDEX "PharmacyAudit_cafeId_createdAt_idx" ON "PharmacyAudit"("cafeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyWalletJob_dedupeKey_key" ON "PharmacyWalletJob"("dedupeKey");

-- CreateIndex
CREATE INDEX "PharmacyWalletJob_completedAt_cancelledAt_nextRunAt_idx" ON "PharmacyWalletJob"("completedAt", "cancelledAt", "nextRunAt");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyStaffPass_cafeId_key" ON "PharmacyStaffPass"("cafeId");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyCustomerPass_claimHash_key" ON "PharmacyCustomerPass"("claimHash");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyCustomerPass_cafeId_customerId_key" ON "PharmacyCustomerPass"("cafeId", "customerId");

-- AddForeignKey
ALTER TABLE "PharmacyMedication" ADD CONSTRAINT "PharmacyMedication_cafeId_customerId_fkey" FOREIGN KEY ("cafeId", "customerId") REFERENCES "Customer"("cafeId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyMissingMedication" ADD CONSTRAINT "PharmacyMissingMedication_cafeId_customerId_medicationId_fkey" FOREIGN KEY ("cafeId", "customerId", "medicationId") REFERENCES "PharmacyMedication"("cafeId", "customerId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyVisit" ADD CONSTRAINT "PharmacyVisit_cafeId_customerId_fkey" FOREIGN KEY ("cafeId", "customerId") REFERENCES "Customer"("cafeId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyWalletJob" ADD CONSTRAINT "PharmacyWalletJob_cafeId_subjectId_fkey" FOREIGN KEY ("cafeId", "subjectId") REFERENCES "Customer"("cafeId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyStaffPass" ADD CONSTRAINT "PharmacyStaffPass_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyCustomerPass" ADD CONSTRAINT "PharmacyCustomerPass_cafeId_customerId_fkey" FOREIGN KEY ("cafeId", "customerId") REFERENCES "Customer"("cafeId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A medication can recur after resolution, but cannot have two open records.
CREATE UNIQUE INDEX "PharmacyMissingMedication_one_open_per_medication"
ON "PharmacyMissingMedication" ("cafeId", "customerId", "medicationId")
WHERE "resolvedAt" IS NULL;

ALTER TABLE "Cafe" ADD CONSTRAINT "Cafe_pharmacyCashiersPerBranch_range"
CHECK ("pharmacyCashiersPerBranch" IS NULL OR ("pharmacyCashiersPerBranch" BETWEEN 1 AND 5));
