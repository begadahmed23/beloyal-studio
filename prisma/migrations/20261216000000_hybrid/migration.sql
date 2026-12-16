-- AlterEnum
ALTER TYPE "BusinessType" ADD VALUE 'PILATES';

-- AlterEnum
ALTER TYPE "LoyaltyMode" ADD VALUE 'HYBRID';

-- CreateTable
CREATE TABLE "HybridConfigChange" (
    "cafeId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT NOT NULL,
    "rules" JSONB NOT NULL,

    CONSTRAINT "HybridConfigChange_pkey" PRIMARY KEY ("cafeId","version")
);

-- CreateTable
CREATE TABLE "HybridConfig" (
    "cafeId" TEXT NOT NULL,
    "rules" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "HybridConfig_pkey" PRIMARY KEY ("cafeId")
);

-- CreateTable
CREATE TABLE "HybridEvent" (
    "seq" SERIAL NOT NULL,
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "payload" JSONB NOT NULL,

    CONSTRAINT "HybridEvent_pkey" PRIMARY KEY ("seq")
);

-- CreateTable
CREATE TABLE "HybridActive" (
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "purchase" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HybridActive_pkey" PRIMARY KEY ("cafeId","customerId")
);

-- CreateIndex
CREATE INDEX "HybridEvent_cafeId_customerId_seq_idx" ON "HybridEvent"("cafeId", "customerId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "HybridEvent_cafeId_key_key" ON "HybridEvent"("cafeId", "key");

-- AddForeignKey
ALTER TABLE "HybridConfigChange" ADD CONSTRAINT "HybridConfigChange_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "HybridConfig"("cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HybridConfig" ADD CONSTRAINT "HybridConfig_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HybridEvent" ADD CONSTRAINT "HybridEvent_cafeId_customerId_fkey" FOREIGN KEY ("cafeId", "customerId") REFERENCES "Customer"("cafeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HybridActive" ADD CONSTRAINT "HybridActive_cafeId_customerId_fkey" FOREIGN KEY ("cafeId", "customerId") REFERENCES "Customer"("cafeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
