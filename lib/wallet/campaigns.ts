import { getLoyaltyProgressTarget } from "@/lib/business/loyalty-target";
import { walletPassTypesForBusiness, walletUpdatesEnabled } from "./config";
import { googleWalletEnabled, googleWalletSavedObjects, googleWalletObjectId, sendGoogleWalletMessage } from "./google";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { passKey, walletRedis, notifyWalletMember } from "./updates";
import { setWalletMessage } from "./messages";
import { memberSegments, type CampaignMember, type CampaignSegment } from "./campaign-segments";

// Environment-isolated alongside existing Wallet registrations.
const prefix = () => `${passKey("campaigns")}:`;
export const campaignKey = (id: string) => `${prefix()}item:${id}`;
const historyKey = (cafeId: string) => `${prefix()}history:${cafeId}`;
export type CampaignRecipient = { id: string; name: string; memberNumber: string; status: "pending" | "accepted" | "failed" | "skipped"; acceptedDevices?: number; failedDevices?: number };
export type WalletCampaign = {
  id: string; cafeId: string; business: string; createdBy: string; segment: CampaignSegment;
  message: string; createdAt: number; sentAt?: number; status: "draft" | "sending" | "complete";
  recipients: CampaignRecipient[];
};
async function hybridMembers(cafeId: string, now: number) {
  const [{ stream }, { empty, replay }, { rulesSchema }, { hybridAudience }] = await Promise.all([
    import("@/lib/hybrid/store"), import("@/lib/hybrid/engine"),
    import("@/lib/hybrid/rules"), import("@/lib/hybrid/audience"),
  ]);
  const [config, events] = await Promise.all([
    prisma.hybridConfig.findUniqueOrThrow({ where: { cafeId }, select: { rules: true } }),
    stream(prisma, cafeId),
  ]);
  const rules = rulesSchema.parse(config.rules);
  const states = replay(events, now);
  return (id: string) => hybridAudience(states.get(id) ?? empty(), rules, now);
}
export async function walletAudience(cafeId: string, timezone: string, now = new Date(), selectedIds?: string[]) {
  const members = await prisma.customer.findMany({
    where: { cafeId, ...(selectedIds ? { id: { in: selectedIds } } : {}) },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: selectedIds?.length ?? 10001,
    select: { id: true, pharmacyAppleReplacedAt: true, pharmacyCustomerPass: { select: { serial: true } }, marketingConsentAt: true, marketingWithdrawnAt: true, name: true, memberNumber: true, birthday: true, createdAt: true, stamps: true, pointsBalance: true, rewardEarnedAt: true, cafe: { select: { businessType: true, rewardTarget: true, loyaltyMode: true } },
      joinLocation: { select: { name: true } },
      pointsTransactions: { where: { kind: "PURCHASE" }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      transactions: { where: { OR: [{ description: null }, { NOT: { description: { startsWith: "Feedback", mode: "insensitive" } } }] }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } } });
  if (members.length > 10000) throw new Error("AUDIENCE_TOO_LARGE");
  if (!members.length) return { totalMembers: 0, walletMembers: 0, members: [], googleUnavailable: false };
  const cafe = await prisma.cafe.findUnique({ where: { id: cafeId }, select: { slug: true } });
  const hybrid = members[0].cafe.loyaltyMode === "HYBRID"
    ? await hybridMembers(cafeId, +now) : null;
  const points = members[0].cafe.loyaltyMode === "POINTS";
  const lowestCost = points ? await prisma.pointsReward.findFirst({
    where: { cafeId, enabled: true, archivedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      locations: { some: { location: { archivedAt: null } } } },
    orderBy: { cost: "asc" }, select: { cost: true },
  }) : null;
  const appleEnabled = walletUpdatesEnabled();
  const passTypes = appleEnabled ? walletPassTypesForBusiness(cafe?.slug) : [];
  let googleIds = new Set<string>();
  let googleUnavailable = false;
  if (cafe) {
    try {
      googleIds = await googleWalletSavedObjects(cafe.slug);
    } catch {
      if (!appleEnabled) throw new Error("WALLET_AUDIENCE_UNAVAILABLE");
      googleUnavailable = true;
      console.warn("Google Wallet audience lookup failed.");
    }
  }
  const audience: CampaignMember[] = [];
  // Pipeline lookups keep existing installs usable; only cards with a live registration qualify.
  for (let start = 0; start < members.length; start += 250) {
    const batch = members.slice(start, start + 250);
    let counts: number[] = [];
    if (appleEnabled) {
      const pipeline = walletRedis().pipeline();
      for (const member of batch) {
        const serial = member.cafe.businessType === "PHARMACY" && member.pharmacyAppleReplacedAt ? member.pharmacyCustomerPass?.serial : member.id;
        for (const type of passTypes) pipeline.hlen(passKey(serial ?? "unregistered", type));
      }
      counts = await pipeline.exec<number[]>();
    }
    for (let i = 0; i < batch.length; i++) {
      const member = batch[i];
      const google = googleIds.size > 0 && googleIds.has(googleWalletObjectId(member.id));
      const apple = passTypes.reduce((total, _, offset) => total + (counts[i * passTypes.length + offset] || 0), 0);
      if (!apple && !google) continue;
      const offersStatus = member.marketingWithdrawnAt ? "withdrawn" : member.marketingConsentAt ? "enabled" : "missing";
      const club = hybrid?.(member.id);
      const lastVisit = club ? club.lastVisit : (points ? member.pointsTransactions[0] : member.transactions[0])?.createdAt ?? null;
      const ready = club ? club.ready : points ? Boolean(lowestCost && member.pointsBalance.gte(lowestCost.cost))
        : Boolean(member.rewardEarnedAt) || member.stamps >= getLoyaltyProgressTarget(member.cafe);
      const activity = memberSegments(member.birthday, member.createdAt, lastVisit, now, timezone, ready, member.cafe.businessType === "PHARMACY");
      if (club) {
        activity.segments.push(club.tier);
        if (club.expiring) activity.segments.push("expiring");
      }
      audience.push({ id: member.id, name: member.name, memberNumber: member.memberNumber, devices: apple + Number(google), offersStatus,
        joinLocationName: member.joinLocation?.name ?? null,
        lastVisitAt: lastVisit?.toISOString() ?? null, ...activity });
    }
  }
  return { totalMembers: members.length, walletMembers: audience.length, members: audience, googleUnavailable };
}
export async function saveCampaign(campaign: WalletCampaign) {
  await walletRedis().set(campaignKey(campaign.id), campaign, { ex: campaign.status === "draft" ? 600 : 30 * 86400 });
}
export async function createCampaign(data: Omit<WalletCampaign, "id" | "createdAt" | "status">) {
  const campaign: WalletCampaign = { ...data, id: randomUUID(), createdAt: Date.now(), status: "draft" };
  await saveCampaign(campaign);
  return campaign;
}
export async function getCampaign(id: string) { return walletRedis().get<WalletCampaign>(campaignKey(id)); }
export async function campaignHistory(cafeId: string) {
  const ids = await walletRedis().zrange<string[]>(historyKey(cafeId), 0, 9, { rev: true });
  if (!ids.length) return [];
  const records = await walletRedis().mget<(WalletCampaign | null)[]>(...ids.map(campaignKey));
  return records.filter((value): value is WalletCampaign => Boolean(value));
}
export async function deleteCampaignHistoryEntry(cafeId: string, id: string) {
  const campaign = await getCampaign(id);
  if (!campaign || campaign.cafeId !== cafeId) return "missing";
  if (campaign.status !== "complete") return "unfinished";

  await walletRedis().multi()
    .zrem(historyKey(cafeId), id)
    .del(campaignKey(id))
    .exec();
  return "deleted";
}

async function releaseBirthdayClaim(key: string, campaignId: string) {
  await walletRedis().eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end", [key], [campaignId]);
}

async function claimBirthdaySend(key: string, campaign: WalletCampaign, recipientId: string) {
  const redis = walletRedis();
  const options = { nx: true, ex: 366 * 86400 } as const;
  if (await redis.set(key, campaign.id, options)) return true;

  const previousId = await redis.get<string>(key);
  if (previousId) {
    // Older sends kept the cooldown even when neither Wallet provider accepted.
    const previous = await getCampaign(previousId);
    const outcome = previous?.recipients.find(recipient => recipient.id === recipientId);
    if (previous?.cafeId !== campaign.cafeId || previous.status !== "complete" ||
        (outcome?.status !== "failed" && outcome?.status !== "skipped")) return false;
    await releaseBirthdayClaim(key, previousId);
  }
  return Boolean(await redis.set(key, campaign.id, options));
}

export async function sendCampaign(campaign: WalletCampaign, eligibleIds: Set<string>) {
  // Persistent claim: a repeat click or HTTP retry cannot send this campaign twice.
  if (!await walletRedis().set(`${campaignKey(campaign.id)}:claimed`, "1", { nx: true, ex: 30 * 86400 })) return getCampaign(campaign.id);
  campaign.status = "sending"; campaign.sentAt = Date.now();
  await saveCampaign(campaign);
  await walletRedis().zadd(historyKey(campaign.cafeId), { score: campaign.sentAt, member: campaign.id });
  await walletRedis().zremrangebyrank(historyKey(campaign.cafeId), 0, -21);
  for (let start = 0; start < campaign.recipients.length; start += 5) {
    await Promise.all(campaign.recipients.slice(start, start + 5).map(async recipient => {
      let accepted = 0, failed = 0;
      let birthdayClaim: string | undefined;
      try {
        if (!eligibleIds.has(recipient.id)) return;
        // Recheck ownership and registration at send time (e.g. pass removed after preview).
        const member = await prisma.customer.findFirst({ where: { id: recipient.id, cafeId: campaign.cafeId, cafe: { isActive: true }, marketingConsentAt: { not: null }, marketingWithdrawnAt: null }, select: { pharmacyAppleReplacedAt: true, pharmacyCustomerPass: { select: { serial: true } }, cafe: { select: { slug: true, timezone: true, businessType: true } } } });
        if (!member) return;
        if (campaign.segment === "birthday_today") {
          const year = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: member.cafe.timezone }).format(new Date());
          const birthdayKey = `${prefix()}cooldown:${campaign.cafeId}:${recipient.id}:birthday:${year}`;
          if (!await claimBirthdaySend(birthdayKey, campaign, recipient.id)) return;
          birthdayClaim = birthdayKey;
        }
        if (walletUpdatesEnabled()) {
          try {
            const serial = member.cafe.businessType === "PHARMACY" && member.pharmacyAppleReplacedAt ? member.pharmacyCustomerPass?.serial : recipient.id;
            const registrations = serial ? await Promise.all(
              walletPassTypesForBusiness(member.cafe.slug).map(type => walletRedis().hlen(passKey(serial, type))),
            ) : [];
            if (registrations.some(count => count > 0)) {
              await setWalletMessage(serial!, campaign.message, campaign.id);
              if (serial !== recipient.id) await prisma.pharmacyCustomerPass.updateMany({ where: { serial: serial!, cafeId: campaign.cafeId }, data: { updatedAt: new Date() } });
              const result = await notifyWalletMember(serial!, false, member.cafe.slug);
              accepted += result?.accepted ?? 0;
              failed += result?.failed ?? 0;
            }
          } catch { failed++; }
        }
        if (googleWalletEnabled() && process.env.GOOGLE_WALLET_CAMPAIGNS_ENABLED === "true") {
          try { if (await sendGoogleWalletMessage(recipient.id, campaign.id, campaign.business, campaign.message)) accepted++; }
          catch { failed++; }
        }
      } catch { failed++; }
      finally {
        recipient.acceptedDevices = accepted;
        recipient.failedDevices = failed;
        recipient.status = accepted ? "accepted" : failed ? "failed" : "skipped";
        if (birthdayClaim && !accepted) {
          await releaseBirthdayClaim(birthdayClaim, campaign.id).catch(() => {
            console.warn("Could not release unsuccessful Wallet birthday campaign claim.");
          });
        }
      }
    }));
    await saveCampaign(campaign);
  }
  campaign.status = "complete";
  await saveCampaign(campaign);
  return campaign;
}
