import { assignedReceptionist } from "@/lib/hybrid/reception-access";
import { rewardScan } from "@/lib/hybrid/reward-scan";
import { verifyReward } from "@/lib/hybrid/reward-qr";
import { put } from "@vercel/blob";
import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { requireSuperAdmin } from "@/lib/require-super-admin";
import { applyPublicRateLimit } from "@/lib/public-api-security";
import { scheduleBusinessWalletUpdate, scheduleWalletUpdate } from "@/lib/wallet/updates";
import { check, Conflict, empty, replay, hasOpenStampCycle, type Entry } from "@/lib/hybrid/engine";
import { rulesSchema, programmeProblem, command } from "@/lib/hybrid/rules";
import { record, stream, enabled } from "@/lib/hybrid/store";
function receptionState(m: ReturnType<typeof empty>) {
  return {
    ...m,
    packs: m.packs.map(p => ({ ...p, paid: undefined, price: undefined })),
    history: m.history.map(h => ({ ...h, paid: undefined, discount: undefined, reason: undefined })),
  };
}
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("deleteMember"), id: z.string().min(1).max(80),
    memberNumber: z.string().min(1).max(100), version: z.number().int(),
    confirmed: z.literal(true),
  }),
  z.object({
    action: z.literal("save"),
    rules: z.unknown(),
    version: z.number().int(),
  }),
  z.object({
    action: z.literal("post"),
    code: z
      .string()
      .regex(/^\d{4}$/)
      .optional(),
    id: z.string().max(80),
    branch: z.string().max(80),
    version: z.number().int(),
    key: z.uuid(),
    op: command,
    confirmed: z.literal(true),
  }),
]);
async function handle(req: NextRequest) {
  const studio = req.nextUrl.searchParams.get("studio"),
    token = req.headers.get("x-member");
  const access = studio
    ? await requireSuperAdmin(req.headers)
    : await requireActiveCafe(req.headers);
  if (!access || ("allowed" in access && !access.allowed))
    return json({ error: "Access denied" }, 403);
  const { user, cafeId } = "allowed" in access ? access.authData : access;
  const owner = user.role === "CAFE_ADMIN",
    admin = owner || !!studio;
  if (!admin && (user.role !== "CASHIER" || !user.cashierLocationId))
    return json({ error: "Assigned branch required" }, 403);
  const id = studio || cafeId;
  if (!id) return json({}, 403);
  const limited = await applyPublicRateLimit(req, "card", "hybrid:" + user.id);
  if (limited) return limited;
  const cafe = await prisma.cafe.findUnique({
    where: { id },
    select: {
      slug: true,
      loyaltyMode: true,
      timezone: true,
      businessType: true,
      hybrid: true,
      locations: {
        where: { archivedAt: null },
        select: { id: true, name: true },
      },
    },
  });
  if (!cafe?.hybrid || cafe.loyaltyMode !== "HYBRID") return json({}, 404);
  const { rules, version } = cafe.hybrid;
  const locations = cafe.locations.filter(
    (l) => admin || l.id === user.cashierLocationId,
  );
  if (!admin && !locations.length)
    return json({ error: "Assigned branch required" }, 403);
  const scan = rewardScan(token ?? "");
  const directory = req.nextUrl.searchParams.get("view") === "directory";
  const manageMembers = !admin && user.role === "CASHIER" && cafe.slug === "oja" && !!enabled(cafe.slug);
  if (directory && !manageMembers) return json({ error: "Reception directory unavailable" }, 403);
  const direct = directory && manageMembers && !token;
  if (req.method === "GET") {
    const members =
      studio || (owner && !token && req.nextUrl.searchParams.get("view") === "settings") || (!owner && !token && !direct)
        ? []
        : await prisma.customer.findMany({
            where: { cafeId: id, ...(scan ? { memberNumber: scan.memberNumber } : token ? { publicToken: token } : {}) },
            select: { updatedAt: true, id: true, name: true, memberNumber: true, createdAt:true,phone:owner || manageMembers,instagram:owner || manageMembers },
          });
    if (scan && (!members[0] || !verifyReward(token!, id, members[0], rulesSchema.parse(rules))))
      return json({ error: "Reward QR expired or changed. Ask for a fresh QR." }, 409);
    if (token && !members.length)
      return json({ error: "Member not found" }, 404);
    const events = members.length || (owner && !token && !studio && req.nextUrl.searchParams.get("view") !== "settings") ? await stream(prisma, id) : [],
      states = replay(events, Date.now());
    const archived = new Set(events.filter(e => e.archived).map(e => e.who));
    return json({
      archivedSales: owner && !token ? [...archived].flatMap(key =>
        states.get(key)?.history.filter(h => h.kind === "single" || h.kind === "purchase") ?? []) : [],
      standardReferralStamps: cafe.slug === "oja",
      rewardIndex: scan?.index,
      rules: rulesSchema.parse(rules),
      version,
      locations,
      admin, manageMembers,
      zone: cafe.timezone,
      pilates: cafe.businessType === "PILATES",
      enabled: !!enabled(cafe.slug),
      members: members.map((u) => {
        const m = states.get(u.id) ?? empty();
        return { ...u, m: owner ? m : receptionState(m) };
      }),
      audit: owner ? events.filter(e => !e.archived).map(({ r, ...e }) => ({ ...e, rate: r.rate })) : [],
    });
  }
  if (req.headers.get("origin") !== req.nextUrl.origin) return json({}, 403);
  if (
    studio &&
    req.headers.get("content-type")?.startsWith("multipart/form-data") &&
    Number(req.headers.get("content-length")) <= 4300000
  ) {
    const file = (await req.formData()).get("logo");
    check(
      file instanceof File &&
        file.size <= 4194304 &&
        ["image/jpeg", "image/png", "image/webp"].includes(file.type),
    );
    const src = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 18000000,
    });
    check(
      ["jpeg", "png", "webp"].includes((await src.metadata()).format ?? ""),
    );
    const blob = await put(
      "cafes/" + id + "/" + crypto.randomUUID() + ".png",
      await src.resize(720, 400, { fit: "inside" }).png().toBuffer(),
      { access: "public" },
    );
    return json({ url: blob.url });
  }
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return json({}, 415);
  if (Number(req.headers.get("content-length")) > 65536) return json({}, 413);
  const reader = req.body?.getReader();
  if (!reader) return json({}, 400);
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > 65536) {
      await reader.cancel();
      return json({}, 413);
    }
    chunks.push(part.value);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  const parsed = body.safeParse(JSON.parse(raw));
  if (!parsed.success)
    return json(
      { error: "Check values, duplicate milestones and thresholds" },
      400,
    );
  const b = parsed.data;
  if (b.action === "deleteMember") {
    if (studio || token || cafe.slug !== "oja" || !enabled(cafe.slug) || !(owner || direct))
      return json({ error: "Member deletion unavailable" }, 403);
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "cafeId" FROM "HybridConfig" WHERE "cafeId"=${id} FOR UPDATE`;
      const staff = await tx.user.findFirst({
        where: owner
          ? { id: user.id, isEnabled: true, role: "CAFE_ADMIN", cafeId: id }
          : assignedReceptionist(user.id, id, user.cashierLocationId),
        select: { id: true },
      });
      check(staff, "Account no longer authorized");
      const changed = await tx.hybridConfig.updateMany({
        where: { cafeId: id, version: b.version, cafe: { slug: "oja", isActive: true, loyaltyMode: "HYBRID" } },
        data: { version: { increment: 1 } },
      });
      check(changed.count === 1, "Activity changed. Refresh before deleting.");
      const member = await tx.customer.findFirst({
        where: { cafeId: id, id: b.id, memberNumber: b.memberNumber }, select: { id: true },
      });
      check(member, "Member not found. Check the member number.");
      const where = { cafeId: id, customerId: b.id };
      await tx.hybridActive.deleteMany({ where });
      // Preserve event order and referral links without retaining a live profile.
      await tx.hybridEvent.updateMany({ where, data: {
        customerId: null, archivedCustomerId: b.id, deletedBy: user.id, deletedAt: new Date(),
      } });
      await tx.customer.delete({ where: { cafeId_id: { cafeId: id, id: b.id } } });
    });
    return json({ ok: true });
  }
  if (b.action === "save") {
    check(admin && version === b.version, "Unauthorized or stale settings");
    const valid = rulesSchema.safeParse(b.rules);
    if (!valid.success) {
      // Handle invalid or untrusted payloads without accessing missing arrays.
      const issue = valid.error.issues[0];
      return json({ error: issue.path.length ? "Check " + issue.path.join(" · ") + ": " + issue.message : "Check active stamp milestones and duplicate bonus thresholds." }, 400);
    }
    const problem = programmeProblem(valid.data);
    if (problem) return json({ error: problem }, 400);
    const updated = valid.data;
    const current = rulesSchema.parse(rules);
    if (!studio) {
      for (const tier of ["standard","gold"] as const)
        check(JSON.stringify(current[tier]) === JSON.stringify(updated[tier]), "Card designs are managed in Studio");
    }
    const stampChanged = current.target !== updated.target ||
      JSON.stringify(current.milestones) !== JSON.stringify(updated.milestones);
    await prisma.$transaction(async tx => {
      // The same tenant lock used by checkout makes the rule revision and
      // every affected member projection one atomic, ordered change.
      await tx.$queryRaw`SELECT "cafeId" FROM "HybridConfig" WHERE "cafeId"=${id} FOR UPDATE`;
      const locked = await tx.hybridConfig.findUniqueOrThrow({ where: { cafeId: id }, select: { version: true } });
      check(locked.version === b.version, "Activity changed. Refresh before saving.");
      if (stampChanged) {
        const at = Date.now();
        const events = await stream(tx, id);
        const before = replay(events, at);
        const archived = new Set(events.filter(e => e.archived).map(e => e.who));
        const revisions: Entry[] = [...before].filter(([key, m]) => !archived.has(key) && hasOpenStampCycle(m, at)).map(([who]) => ({
          key: crypto.randomUUID(), who, at, actor: user.name + " · " + user.id,
          branch: "Settings", zone: cafe.timezone, stampRevision: true,
          op: command.parse({ kind: "notice", reason: "Stamp rules updated" }),
          r: updated,
        }));
        if (revisions.length) {
          const after = replay([...events, ...revisions], at);
          await tx.hybridEvent.createMany({ data: revisions.map(e => ({
            cafeId: id, customerId: e.who, key: e.key, at: new Date(at), branch: e.branch,
            actor: e.actor, kind: e.op.kind,
            payload: { op: e.op, r: e.r, zone: e.zone, stampRevision: true },
          })) });
          // Keep the legacy read cache aligned with the event projection.
          const groups = new Map<number, string[]>();
          for (const e of revisions) {
            const stamps = after.get(e.who)!.stamps;
            const ids = groups.get(stamps) ?? [];
            ids.push(e.who);
            groups.set(stamps, ids);
          }
          for (const [stamps, ids] of groups) {
            await tx.customer.updateMany({ where: { cafeId: id, id: { in: ids } }, data: { stamps } });
          }
        }
      }
      await tx.cafe.update({
        where: { id },
        data: {
          hybrid: {
            update: {
              where: { version },
              data: {
                rules: updated,
                version: { increment: 1 },
                changes: { create: { actor: user.id, version, rules: updated } },
              },
            },
          },
          logoUrl: updated.standard.logo || null,
          rewardTarget: updated.target,
          rewardName: updated.milestones.find(m => m.enabled && m.stamp === updated.target)?.name ?? "Stamp reward",
          primaryColor: updated.standard.ink,
          secondaryColor: updated.standard.accent,
          backgroundColor: updated.standard.paper,
        },
      });
    }, { timeout: 20000 });
    // Reuse existing Wallet refresh after the settings transaction commits.
    // Pure earning/expiry changes do not alter already-earned balances.
    if (["standard", "gold", "target", "milestones", "shop"].some(key =>
      JSON.stringify(current[key as keyof typeof current]) !== JSON.stringify(updated[key as keyof typeof updated])))
      scheduleBusinessWalletUpdate(id);
  } else {
    check(
      !studio &&
        locations.some((l) => l.id === b.branch) &&
        !["join", "notice"].includes(b.op.kind),
      "Unauthorized action",
    );
    check(
      owner || manageMembers ||
        !["reverse", "adjust", "extend"].includes(
          b.op.kind,
        ),
      "Owner required",
    );
    const manualClaim = b.op.shop.length > 0 || b.op.gifts.length > 0;
    if (!scan && ((!owner && !direct) || manualClaim)) {
      check(owner || direct || token, "Rescan member");
      const member = await prisma.customer.findFirst({
        where: { id: b.id, cafeId: id, ...(!owner && !direct && { publicToken: token! }) },
        select: { updatedAt: true },
      });
      check(member, "Rescan member");
      if (manualClaim) {
        // All staff and branches share one attempt budget for this card revision.
        const blocked = await applyPublicRateLimit(req, "gift", [id, b.id, +member.updatedAt].join(":"));
        if (blocked) return blocked;
      }
    }
    const result = await prisma.$transaction((tx) =>
      record(
        tx,
        id,
        b.id,
        user.name + " · " + user.id,
        b.branch,
        b.key,
        b.op,
        b.version,
        b.code,
        owner ? user.id : undefined,
        !owner ? user.id : undefined,
        scan ? token! : undefined,
      ),
    );
    result.ids.forEach(memberId => scheduleWalletUpdate(memberId, manualClaim && memberId === b.id ? "redemption" : "balance"));
    // The journal transaction already replayed the authoritative state.
    // Return it only after commit, and never expose other members to reception.
    if (result.projection && !scan && !direct) {
      const { states, event, version, at } = result.projection;
      const { r: eventRules, ...audit } = event;
      const own = states.get(b.id);
      return json({ ok: true, patch: {
        version, at,
        states: owner ? [...states].map(([id, m]) => ({ id, m })) :
          own ? [{ id: b.id, m: receptionState(own) }] : [],
        ...(owner && { audit: { ...audit, rate: eventRules.rate } }),
      } });
    }
  }
  return json({ ok: true });
}
export async function GET(req: NextRequest) {
  try {
    return await handle(req);
  } catch (e) {
    return json(
      {
        error:
          e instanceof Conflict ? e.message : "Unable to load Hybrid account",
      },
      409,
    );
  }
}
export const POST = GET;
