import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { walletUpdatesEnabled } from "@/lib/wallet/config";
import { googleWalletEnabled, updateGoogleWalletClass } from "@/lib/wallet/google";
import { getWalletNotificationSettings } from "@/lib/wallet/notification-settings";
import { refreshBusinessWalletMembers, walletRedis } from "@/lib/wallet/updates";

export const maxDuration = 120;

const slugs = ["kato", "loretto"];
const noStore = { "Cache-Control": "private, no-store" };
type Status = { state: "running" | "finished" | "failed"; results?: unknown };

// The release operator provisions a short-lived digest for this one refresh.
function releaseDigest(request: Request) {
  const [digest, expires] = (process.env.DEMO_WALLET_RELEASE_AUTH ?? "").split(":");
  const expiry = Number(expires);
  const now = Date.now();
  if (process.env.VERCEL_ENV !== "production" || !/^[0-9a-f]{64}$/.test(digest) ||
    !Number.isSafeInteger(expiry) || expiry <= now || expiry - now > 60 * 60 * 1000) return null;
  const token = new URL(request.url).searchParams.get("run");
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const supplied = createHash("sha256").update(token).digest();
  return timingSafeEqual(supplied, Buffer.from(digest, "hex")) ? digest : null;
}

export async function GET(request: Request) {
  const digest = releaseDigest(request);
  if (!digest) return new Response(null, { status: 404, headers: noStore });
  if (!walletUpdatesEnabled() || !googleWalletEnabled()) {
    return Response.json({ state: "wallet-unavailable" }, { status: 503, headers: noStore });
  }

  const redis = walletRedis();
  const key = `beloyal:wallet:demo-release:${digest}`;
  const started = await redis.set<Status>(key, { state: "running" }, { nx: true, ex: 180 });
  if (!started) {
    const status = await redis.get<Status>(key);
    return Response.json(status ?? { state: "running" }, { headers: noStore });
  }

  after(async () => {
    try {
      const cafes = await prisma.cafe.findMany({
        where: { slug: { in: slugs }, businessType: "CAFE", loyaltyMode: "STAMPS" },
      });
      if (cafes.length !== slugs.length) throw new Error("Demo cafés could not be resolved.");
      const results = await Promise.all(cafes.map(async (cafe) => {
        await prisma.cafe.update({ where: { id: cafe.id }, data: { updatedAt: new Date() } });
        const [googleClass, members] = await Promise.allSettled([
          getWalletNotificationSettings(cafe.id).then(settings => updateGoogleWalletClass(cafe, settings)),
          refreshBusinessWalletMembers(cafe.id),
        ]);
        return {
          slug: cafe.slug,
          googleClass: googleClass.status,
          members: members.status === "fulfilled" ? members.value : null,
        };
      }));
      await redis.set<Status>(key, { state: "finished", results }, { ex: 86400 });
      console.info("Demo Wallet release refresh finished", results);
    } catch {
      await redis.set<Status>(key, { state: "failed" }, { ex: 86400 });
      console.error("Demo Wallet release refresh failed.");
    }
  });

  return Response.json({ state: "running" }, { status: 202, headers: noStore });
}
