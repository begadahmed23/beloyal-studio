CREATE TABLE IF NOT EXISTS "VehicleRecord" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL, "customerId" TEXT NOT NULL,
 model TEXT NOT NULL, plate TEXT NOT NULL, "actorId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("cafeId","customerId") REFERENCES "Customer"("cafeId",id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "VehicleRecord_cafeId_customerId_createdAt_idx" ON "VehicleRecord"("cafeId","customerId","createdAt");
