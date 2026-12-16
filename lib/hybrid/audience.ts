import { available, balance, day, status, type Member } from "./engine";
import type { Rules } from "./rules";

export function hybridAudience(m: Member, r: Rules, now: number) {
  const visit = m.visits.at(-1);
  const points = balance(m, now);
  return {
    lastVisit: visit ? new Date(visit.at) : null,
    tier: m.tier,
    expiring: m.packs.some(p => status(p, now) === "Active" && p.end <= now + 7 * day),
    ready: available(m, now).length > 0 || r.shop.some(s =>
      s.enabled && s.cost <= points && (s.type !== "first" || !m.packs.length)),
  };
}
