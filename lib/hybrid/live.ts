import { createHmac, timingSafeEqual } from "node:crypto";

// Authenticate the per-card polling scope without putting a public token in Redis.
// Only a previous successful Hybrid read can issue a short-lived watch.
export function signWatch(
  token: string,
  revision: number,
  issued = Date.now(),
) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Missing auth configuration");
  const signature = createHmac("sha256", secret)
    .update("hybrid-watch:" + token + ":" + revision + ":" + issued)
    .digest("hex");
  return [revision, issued, signature].join(".");
}
export function verifyWatch(
  token: string,
  watch: string | null,
  now = Date.now(),
) {
  if (
    !watch ||
    !/^\d{13}\.\d{13}\.[a-f0-9]{64}$/.test(watch) ||
    !/^[a-f0-9]{48}$/i.test(token)
  )
    return null;
  const [revision, issued] = watch.split(".").map(Number);
  if (
    issued > now ||
    now - issued > 30000 ||
    !timingSafeEqual(
      Buffer.from(watch),
      Buffer.from(signWatch(token, revision, issued)),
    )
  )
    return null;
  return { revision, issued };
}
