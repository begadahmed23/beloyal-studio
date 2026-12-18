import { requiresRewardCode } from "./reward-scan";
import { referralTarget } from "./referral";
import { isDeepStrictEqual } from "node:util";
import { verifyReward } from "./reward-qr";
import { confirmCode } from "./confirmation";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  check,
  empty,
  replay,
  occupiesSlot,
  isException,
  balance,
  type Entry,
} from "./engine";
import { command, rulesSchema, type Command } from "./rules";
export const enabled = (slug: string) =>
  process.env.VERCEL_ENV === "production"
    ? slug === "oja"
    : process.env.HYBRID_REVIEW_SLUGS?.split(",").includes(slug);
type Tx = Prisma.TransactionClient;
export async function stream(db: Tx, cafeId: string) {
  const rows = await db.hybridEvent.findMany({
    where: { cafeId },
    orderBy: { seq: "asc" },
  });
  return rows.map((e) => ({
    ...(e.payload as unknown as Entry),
    who: e.customerId ?? e.archivedCustomerId!,
    archived: e.customerId === null,
    at: +e.at,
    key: e.key,
    branch: e.branch,
    actor: e.actor,
  }));
}
export async function readMember(cafeId: string, id: string) {
  const [cfg, events] = await Promise.all([
    prisma.hybridConfig.findUniqueOrThrow({where: { cafeId }, select: { rules: true }}),
    stream(prisma, cafeId),
  ]);
  const m = replay(events, Date.now()).get(id) ?? empty();
  return { m, r: rulesSchema.parse(cfg.rules) };
}
export async function record(
  tx: Tx,
  cafeId: string,
  who: string,
  actor: string,
  branch: string,
  key: string,
  op: Command,
  version?: number,
  code?: string,
  ownerId?: string,
  cashierId?: string,
  rewardQr?: string,
) {
  await tx.$queryRaw`SELECT "cafeId" FROM "HybridConfig" WHERE "cafeId"=${cafeId} FOR UPDATE`;
  const cfg = await tx.hybridConfig.findUniqueOrThrow({
    where: { cafeId },
    include: {
      cafe: {
        select: {
          timezone: true,
          loyaltyMode: true,
          slug: true,
          isActive: true,
        },
      },
    },
  });
  check(
    cfg.cafe.loyaltyMode === "HYBRID" &&
      enabled(cfg.cafe.slug) &&
      cfg.cafe.isActive,
    "Review is disabled",
  );
  const ojaReception = cfg.cafe.slug === "oja" && !!cashierId && !ownerId;
  if (ojaReception || op.kind === "award" || (!ownerId && ["freeze","resume"].includes(op.kind))) {
    check(cashierId, "Reception account required");
    const cashier = await tx.user.findFirst({
      where: {
        id: cashierId,
        role: "CASHIER",
        isEnabled: true,
        cashierCafeId: cafeId,
        cashierLocationId: branch,
        cashierLocation: { cafeId, archivedAt: null },
      },
      select: { name: true },
    });
    check(cashier, "Assigned receptionist required");
    actor = cashier.name + " · " + cashierId;
  }
  const ojaOwnerClaim = cfg.cafe.slug === "oja" && !!ownerId && op.shop.length > 0;
  if (!ojaReception && (ojaOwnerClaim || (isException(op.kind)&&!(cashierId&&!ownerId&&op.kind!=="extend")) || op.kind === "adjust" || op.kind === "reverse")) {
    check(ownerId, "Owner required");
    const owner = await tx.user.findFirst({
      where: { id: ownerId, cafeId, role: "CAFE_ADMIN", isEnabled: true },
      select: { name: true },
    });
    check(owner, "Owner required");
    actor = owner.name + " · " + ownerId;
  }
  const existing = await tx.hybridEvent.findUnique({
    where: { cafeId_key: { cafeId, key } },
  });

  check(
    existing ||
      version === cfg.version ||
      op.kind === "join" ||
      op.kind === "notice",
    "Activity changed. Refresh before confirming.",
  );
  const customer = await tx.customer.findUniqueOrThrow({
    where: { cafeId_id: { cafeId, id: who } },
  });

  if (op.kind === "refer" || (op.kind === "join" && op.target)) {
    const target = referralTarget(op.target ?? "", op.kind === "refer");
    check(target, "Invalid referral code");
    const ref = await tx.customer.findUnique({
      where: target.startsWith("BL-")
        ? { cafeId_memberNumber: { cafeId, memberNumber: target } }
        : { cafeId_phone: { cafeId, phone: target } },
    });
    check(
      ref &&
        ref.id !== who &&
        (!ref.phone || ref.phone !== customer.phone) &&
        (!ref.instagram || ref.instagram !== customer.instagram),
      "Invalid referral code",
    );
    op = { ...op, target: ref.id };
  }
  if (existing) {
    check(
      existing.actor === actor &&
        existing.customerId === who &&
        existing.branch === branch &&
        isDeepStrictEqual(
          (existing.payload as unknown as Entry).op,
          JSON.parse(JSON.stringify(op)),
        ),
      "Key already used",
    );
    return { ids: [], projection: null };
  }
  if (rewardQr) {
    check(verifyReward(rewardQr, cafeId, customer, rulesSchema.parse(cfg.rules), op),
      "Reward QR expired or changed. Ask for a fresh QR.");
  } else if (requiresRewardCode(ojaReception || ojaOwnerClaim, op))
    check(
      confirmCode(code ?? "", who, customer.updatedAt),
      "Invalid or expired reward code",
    );
  const events = await stream(tx, cafeId),
    at = Date.now();
  const entry = {
    key,
    who,
    at,
    actor,
    branch,
    op,
    standardReferralStamps: cfg.cafe.slug === "oja",
    r: rulesSchema.parse(cfg.rules),
    zone: cfg.cafe.timezone,
  };
  const previous = replay(events, at),
    next = replay([...events, entry], at);
  const m = next.get(who)!;
  if (op.kind === "reverse") {
    // Never silently move later visits, change prices or lose a subsequent paid transaction.
    for (const h of previous.get(who)?.history ?? []) {
      if (h.key === op.target) continue;
      const n = m.history.find((a) => a.key === h.key);
      check(
        n &&
          n.paid === h.paid &&
          n.pack === h.pack &&
          n.originalEnd === h.originalEnd &&
          n.adjustedEnd === h.adjustedEnd,
        "Reverse dependent activity first",
      );
    }
  }
  // Keep original effects on the journal even after a later correction changes the projection.
  const effects = {
    history: m.history.at(-1),
    purchases: m.packs.filter((p) => p.key === key),
    visits: m.visits.filter((v) => v.key === key),
    gifts: m.gifts.filter((g) => g.at === at || g.used === key),
    points: m.lots.filter((l) => l.key.startsWith(key + ":")),
    spent: m.debits.filter((d) => d.key === key),
    referralStamps: m.ref
      ? next.get(m.ref)?.referralStamps.filter(credit => credit.key === key)
      : [],
    referral: m.ref
      ? next.get(m.ref)?.lots.filter((l) => l.key.startsWith(key + ":"))
      : [],
  };
  await tx.hybridEvent.create({
    data: {
      key,
      customerId: who,
      cafeId,
      actor,
      branch,
      kind: op.kind,
      at: new Date(at),
      payload: {
        op,
        r: entry.r,
        standardReferralStamps: entry.standardReferralStamps,
        zone: entry.zone,
        effects: JSON.parse(JSON.stringify(effects)),
      },
    },
  });
  await tx.hybridConfig.update({
    where: { cafeId },
    data: { version: { increment: 1 } },
  });
  const affected = new Set([who]);
  for (const ref of [m.ref, previous.get(who)?.ref])
    if (ref && !isDeepStrictEqual(previous.get(ref), next.get(ref)))
      affected.add(ref);
  for (const event of events) if (event.archived) affected.delete(event.who);
  for (const id of affected) {
    const state = next.get(id) ?? empty();
    await tx.customer.update({
      where: { cafeId_id: { cafeId, id } },
      data: {
        stamps: state.stamps,
        pointsBalance: balance(state, at),
        updatedAt: new Date(id === who ? Math.max(at, +customer.updatedAt + 1) : at),
      },
    });
    await tx.hybridActive.deleteMany({ where: { cafeId, customerId: id } });
    for (const p of state.packs.filter((p) => occupiesSlot(p, at)))
      await tx.hybridActive.create({
        data: {
          cafeId,
          customerId: id,
          purchase: p.key,
          expires: new Date(p.end),
        },
      });
  }
  return {
    ids: [...affected],
    projection: { version: cfg.version + 1, at, states: next, event: entry },
  };
}
export async function enroll(
  tx: Tx,
  cafeId: string,
  who: string,
  branch: string,
  code?: string,
  actor = "Self registration",
) {
  return record(
    tx,
    cafeId,
    who,
    actor,
    branch,
    crypto.randomUUID(),
    command.parse({ kind: "join", target: code }),
  );
}
export async function walletData(id: string) {
  const u = await prisma.customer.findUniqueOrThrow({
    where: { id },
    select: { cafeId: true, cafe: { select: { timezone: true } } },
  });
  const { m, r } = await readMember(u.cafeId, id);
  const { display } = await import("./display");
  return {
    ...display(m, r, Date.now(), u.cafe.timezone),
    message: m.message,
    savedPoints: balance(m, Date.now()),
    stamps: m.stamps,
  };
}
