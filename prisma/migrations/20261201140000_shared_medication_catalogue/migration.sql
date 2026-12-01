BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE "MedicationCatalogueEntry" (
    "key" VARCHAR(120) PRIMARY KEY,
    "approvedName" VARCHAR(120),
    "mergedInto" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MedicationCatalogueEntry_mergedInto_fkey"
        FOREIGN KEY ("mergedInto") REFERENCES "MedicationCatalogueEntry"("key") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MedicationCatalogueEntry_valid_state"
        CHECK ("mergedInto" IS NULL OR ("mergedInto" <> "key" AND "approvedName" IS NULL))
);

CREATE TABLE "MedicationCatalogueSubmission" (
    "cafeId" TEXT NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("cafeId", "key"),
    CONSTRAINT "MedicationCatalogueSubmission_key_fkey"
        FOREIGN KEY ("key") REFERENCES "MedicationCatalogueEntry"("key") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "MedicationCatalogueLimit" (
    "cafeId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "window" INTEGER NOT NULL,
    "count" INTEGER NOT NULL CHECK ("count" > 0),
    PRIMARY KEY ("cafeId", "purpose")
);

CREATE INDEX "MedicationCatalogueEntry_mergedInto_idx" ON "MedicationCatalogueEntry" ("mergedInto");
CREATE INDEX "MedicationCatalogueEntry_key_trgm_idx" ON "MedicationCatalogueEntry" USING GIN ("key" gin_trgm_ops);
CREATE INDEX "MedicationCatalogueSubmission_key_idx" ON "MedicationCatalogueSubmission" ("key");

COMMIT;
