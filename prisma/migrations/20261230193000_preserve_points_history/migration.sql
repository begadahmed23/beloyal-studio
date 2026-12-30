-- Keep purchases, refunds and redemptions when a membership is removed.
-- The foreign key still restricts deletion until the app detaches the history.
ALTER TABLE "PointsTransaction" ALTER COLUMN "customerId" DROP NOT NULL;
