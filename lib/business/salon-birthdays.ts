import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Return upcoming calendar dates only. The cashier never receives a birth year.
export function salonBirthdays(cafeId: string, timezone: string, locationId: string | null, now = new Date()) {
  const scope = locationId ? Prisma.sql`AND (m."joinLocationId" = ${locationId}
    OR (m."joinLocationId" IS NULL AND NOT EXISTS (
      SELECT 1 FROM "CafeLocation" l WHERE l."cafeId" = m."cafeId" AND l."archivedAt" IS NULL AND l.id <> ${locationId}
    )))` : Prisma.empty;
  return prisma.$queryRaw<{ memberNumber: string; name: string; days: number; date: string }[]>`
    WITH dates AS (
      SELECT days, (${now.toISOString()}::timestamptz AT TIME ZONE ${timezone})::date + days AS day
      FROM generate_series(0, 30) AS days
    )
    SELECT m."memberNumber", m.name, d.days, to_char(d.day, 'YYYY-MM-DD') AS date
    FROM "Customer" m JOIN dates d ON (
      to_char(m.birthday, 'MM-DD') = to_char(d.day, 'MM-DD')
      OR (to_char(m.birthday, 'MM-DD') = '02-29' AND to_char(d.day, 'MM-DD') = '02-28'
        AND to_char(d.day + 1, 'MM-DD') = '03-01')
    )
    WHERE m."cafeId" = ${cafeId} ${scope}
    ORDER BY d.days, m.name, m."memberNumber"
  `;
}
