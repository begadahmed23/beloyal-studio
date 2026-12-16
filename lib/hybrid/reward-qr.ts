import { createHmac, timingSafeEqual } from "node:crypto";
import type { Command, Rules } from "./rules";
import { rewardScan, rewardTask } from "./reward-scan";

type Card = { id: string; memberNumber: string; updatedAt: Date };
const lifetime = 300000;
function signature(
  cafe: string,
  card: Card,
  rules: Rules,
  index: number,
  expires: number,
) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Missing auth configuration");
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "hybrid-reward-v1",
        cafe,
        card.id,
        card.memberNumber,
        +card.updatedAt,
        index,
        expires,
        rules.shop[index],
      ]),
    )
    .digest("hex")
    .slice(0, 32);
}
export function issueReward(
  cafe: string,
  card: Card,
  rules: Rules,
  index: number,
  now = Date.now(),
) {
  const expires = now + lifetime;
  return [
    "BHQ1",
    card.memberNumber.slice(3),
    index,
    expires,
    signature(cafe, card, rules, index, expires),
  ].join(":");
}
export function verifyReward(
  value: string,
  cafe: string,
  card: Card,
  rules: Rules,
  op?: Command,
  now = Date.now(),
) {
  const scan = rewardScan(value);
  if (
    !scan ||
    scan.memberNumber !== card.memberNumber ||
    scan.expires <= now ||
    scan.expires > now + lifetime
  )
    return false;
  const reward = rules.shop[scan.index];
  if (
    !reward?.enabled ||
    (op &&
      (op.shop.length !== 1 ||
        op.shop[0] !== scan.index ||
        op.gifts.length ||
        op.kind !== rewardTask(reward.type)))
  )
    return false;
  return timingSafeEqual(
    Buffer.from(scan.signature),
    Buffer.from(signature(cafe, card, rules, scan.index, scan.expires)),
  );
}
