import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { stream, enabled, record } from "@/lib/hybrid/store";
import { command, rulesSchema } from "@/lib/hybrid/rules";
import { balance, replay, status } from "@/lib/hybrid/engine";
import { reminders } from "@/lib/hybrid/reminders";
import { scheduleWalletUpdate } from "@/lib/wallet/updates";

// A dry run is the default. No cron is registered during review.
export async function POST(request: Request) {
  const secret = process.env.HYBRID_JOB_SECRET;
  const token = Buffer.from(request.headers.get("authorization") ?? "");
  if (
    !secret ||
    secret.length < 32 ||
    token.length !== Buffer.byteLength("Bearer " + secret) ||
    !timingSafeEqual(token, Buffer.from("Bearer " + secret))
  )
    return new Response(null, { status: 403 });
  let count = 0;
  const now = Date.now();
  for (const slug of process.env.HYBRID_REVIEW_SLUGS?.split(",") ?? []) {
    if (!enabled(slug)) continue;
    const cafe = await prisma.cafe.findUnique({
      where: { slug },
      include: {
        hybrid: true,
        customers: {
          select: {
            id: true,
            marketingConsentAt: true,
            stamps: true,
            pointsBalance: true,
            hybridActive: true,
          },
        },
      },
    });
    if (
      !cafe?.hybrid ||
      !cafe.isActive ||
      cafe.loyaltyMode !== "HYBRID" ||
      !["TRIAL", "ACTIVE"].includes(cafe.subscriptionStatus) ||
      Number(
        (cafe.subscriptionStatus === "TRIAL"
          ? cafe.trialEndsAt
          : cafe.subscriptionEndsAt) ?? 0,
      ) <= now
    )
      continue;
    const r = rulesSchema.parse(cafe.hybrid.rules),
      events = await stream(prisma, cafe.id),
      members = replay(events, now);
    const sent = new Set(events.map((e) => e.key));
    for (const u of cafe.customers) {
      const m = members.get(u.id);
      if (!m) continue;
      const due = u.marketingConsentAt
        ? reminders(m, r, now, cafe.timezone)
        : [];
      const active = m.packs.find((p) =>
        ["Active", "Frozen"].includes(status(p, now)),
      );
      if (
        m.stamps !== u.stamps ||
        balance(m, now) !== Number(u.pointsBalance) ||
        active?.key !== u.hybridActive?.purchase
      )
        due.push({
          id: "balance" + m.history.at(-1)?.key,
          text: "Your club balance has changed",
        });
      for (const item of due) {
        const key = createHash("sha256")
          .update(u.id + "|" + item.id)
          .digest("hex");
        if (sent.has(key)) continue;
        count++;
        if (process.env.HYBRID_RUN_JOBS === "true") {
          const ids = await prisma.$transaction((tx) =>
            record(
              tx,
              cafe.id,
              u.id,
              "Reminder service",
              "online",
              key,
              command.parse({
                kind: "notice",
                reason: item.text.slice(0, 100),
              }),
            ),
          );
          ids.forEach(scheduleWalletUpdate);
        }
      }
    }
  }
  return Response.json({
    count,
    dryRun: process.env.HYBRID_RUN_JOBS !== "true",
  });
}
