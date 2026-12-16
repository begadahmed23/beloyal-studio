import { createHmac, timingSafeEqual } from "node:crypto";
import { rewardClaimLifetimeMs } from "../business/reward-claim";
// Bind the short-lived challenge to a single revision of the customer's card.
export function challenge(id: string, updatedAt: Date, now = Date.now()) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Missing auth configuration");
  const value = createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "hybrid-claim-v2",
        id,
        +updatedAt,
        Math.floor(now / rewardClaimLifetimeMs),
      ]),
    )
    .digest();
  return String(value.readUInt32BE(0) % 10000).padStart(4, "0");
}
export function confirmCode(code: string, id: string, updatedAt: Date) {
  return (
    /^\d{4}$/.test(code) &&
    timingSafeEqual(Buffer.from(code), Buffer.from(challenge(id, updatedAt)))
  );
}
