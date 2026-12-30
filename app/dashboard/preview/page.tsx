import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Prisma } from "@prisma/client";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { prisma } from "@/lib/prisma";
import { local, replay } from "@/lib/hybrid/engine";
import { stream, enabled } from "@/lib/hybrid/store";
import { currency } from "@/lib/business/jordan";
import Revenue from "./Revenue";
import type { Row } from "./series";

export default async function Preview() {
  if (process.env.VERCEL_ENV !== "preview" && process.env.NODE_ENV !== "development") notFound();
  const access = await requireActiveCafe(await headers());
  if (!access.allowed) notFound();
  const { user, cafe, cafeId } = access.authData;
  if (!cafeId || !cafe || user.role !== "CAFE_ADMIN" || cafe.businessType === "PHARMACY") notFound();
  const now = Date.now(), zone = cafe.timezone, today = local(now,zone);
  const hybrid = cafe.loyaltyMode === "HYBRID";
  if (hybrid && !enabled(cafe.slug)) notFound();
  const branches = await prisma.cafeLocation.findMany({where:{cafeId},select:{id:true,name:true},orderBy:{name:"asc"}});
  let rows: Row[];
  if (hybrid) {
    const members = replay(await stream(prisma,cafeId),now);
    const clock = new Intl.DateTimeFormat("en-GB",{hour:"2-digit",hourCycle:"h23",timeZone:zone});
    const groups = new Map<string,Row>();
    for (const member of members.values()) for (const event of member.history) {
      if (event.kind !== "single" && event.kind !== "purchase") continue;
      const day = local(event.at,zone), hour = day===today ? Number(clock.format(event.at)) : 0;
      const key = [day,hour,event.branch].join("/");
      const row = groups.get(key) ?? {day,hour,branch:event.branch,cents:0,count:0};
      row.cents += Math.round(event.paid*100);
      row.count++;
      groups.set(key,row);
    }
    rows = [...groups.values()];
  } else {
    const ledger = cafe.loyaltyMode==="POINTS" ? Prisma.sql`
      SELECT "createdAt","locationId", CASE WHEN kind='REFUND' THEN -amount ELSE amount END AS net
      FROM "PointsTransaction" WHERE "cafeId"=${cafeId} AND amount IS NOT NULL AND kind IN ('PURCHASE','REFUND')
    ` : Prisma.sql`
      SELECT "createdAt","locationId","purchaseAmount" AS net FROM "StampTransaction"
      WHERE "cafeId"=${cafeId} AND type='ADD' AND "purchaseAmount" IS NOT NULL
    `;
    rows = await prisma.$queryRaw<Row[]>`
      WITH sales AS (${ledger}), localized AS (
        SELECT ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone} AS dt, "locationId", net FROM sales
      )
      SELECT to_char(dt,'YYYY-MM-DD') AS day,
        CASE WHEN dt::date=${today}::date THEN extract(hour FROM dt)::int ELSE 0 END AS hour,
        coalesce("locationId",'unassigned') AS branch, (sum(net)*100)::float8 AS cents, count(*)::int AS count
      FROM localized GROUP BY 1,2,3`;
  }
  return <Revenue rows={rows} branches={branches} today={today} currency={currency(cafe.slug)} />;
}
