import { balance, status, type Member } from "./engine";
import type { Rules } from "./rules";
export function date(t: number, zone = "Africa/Cairo") {
  return t
    ? new Date(t).toLocaleDateString("en-GB", {
        timeZone: zone,
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
}
export function display(m: Member, r: Rules, t: number, zone?: string) {
  const gold = m.tier === "gold",
    d = r[m.tier],
    target = m.stamps ? m.target : r.target;
  const pack =
    m.packs.find((p) => status(p, t) === "Active") ??
    m.packs.find((p) => !p.start);
  const rewards = (m.stamps ? m.milestones : r.milestones)
    .filter((g) => g.enabled && !(g.type === "first" && m.packs.length))
    .sort((a, b) => a.stamp - b.stamp);
  const next = rewards.find((g) => g.stamp > m.stamps);
  return {
    ...d,
    gold,
    target,
    pack,
    rewards,
    label: gold ? "Points" : "Stamps",
    value: gold
      ? balance(m, t).toLocaleString("en-US")
      : m.stamps + " / " + target,
    detail: gold
      ? pack
        ? pack.sessions - pack.used + " of " + pack.sessions + " sessions left"
        : "No active package"
      : next
        ? next.name + " · Stamp " + next.stamp
        : m.stamps === target
          ? "Cycle complete"
          : "Collect stamps",
    expiry: gold
      ? pack?.end
        ? date(pack.end, zone)
        : pack
          ? "First visit"
          : "—"
      : date(m.end, zone),
  };
}
