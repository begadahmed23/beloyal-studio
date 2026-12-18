ALTER TABLE "HybridEvent"
  ADD COLUMN IF NOT EXISTS "archivedCustomerId" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3),
  ALTER COLUMN "customerId" DROP NOT NULL,
  ADD CONSTRAINT "HybridEvent_member_or_archive" CHECK (
    ("customerId" IS NOT NULL AND "archivedCustomerId" IS NULL) OR
    ("customerId" IS NULL AND "archivedCustomerId" IS NOT NULL AND "deletedBy" IS NOT NULL AND "deletedAt" IS NOT NULL)
  );
