-- Preserve all three existing cases. Bonuses are non-cash credits linked to a purchase.
ALTER TABLE "PointsTransaction"
  DROP CONSTRAINT "PointsTransaction_kind_consistency",
  ADD CONSTRAINT "PointsTransaction_kind_consistency" CHECK (
    (kind = 'PURCHASE' AND delta >= 0 AND amount > 0 AND "pointsPerHundred" > 0 AND "purchaseId" IS NULL AND "rewardId" IS NULL)
    OR (kind = 'REDEMPTION' AND delta < 0 AND amount IS NULL AND "purchaseId" IS NULL AND "rewardId" IS NOT NULL)
    OR (kind = 'REFUND' AND delta <= 0 AND amount > 0 AND "purchaseId" IS NOT NULL AND "rewardId" IS NULL AND reason IS NOT NULL)
    OR (kind = 'REFERRAL' AND delta = 200 AND amount IS NULL AND "pointsPerHundred" IS NULL AND "purchaseId" IS NOT NULL AND "rewardId" IS NULL)
  );
CREATE TABLE "PointsReferral" (
  "cafeId" TEXT NOT NULL,
  "friendId" TEXT NOT NULL,
  "referrerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("cafeId", "friendId"),
  CHECK ("friendId" <> "referrerId"),
  FOREIGN KEY ("cafeId", "friendId") REFERENCES "Customer"("cafeId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("cafeId", "referrerId") REFERENCES "Customer"("cafeId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PointsReferral_cafeId_referrerId_idx" ON "PointsReferral"("cafeId","referrerId");
