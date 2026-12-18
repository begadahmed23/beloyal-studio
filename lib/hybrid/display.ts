import { available, balance, occupiesSlot, type Pack, type Member } from "./engine";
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
export function validity(p: Pack, zone?: string) {
  if (p.frozenAt !== undefined)
    return (
      "Paused · " + Math.ceil((p.end - p.frozenAt) / 86400000) + " days left"
    );
  if (!p.start)
    return (
      p.days +
      (p.onVisit ? " days from first session" : " days after current package")
    );
  return date(p.end, zone);
}
function rewardPhrase(name:string){
  return name
    .replace(/^Free pair of grip socks$/, "a free pair of grip socks")
    .replace(/^Free Reformer Pilates session$/, "a free Reformer Pilates session")
    .replace(/^Reformer session for two$/, "a Reformer session for two")
    .replace(/off next package$/, "off your next package")
    .replace(/^Three free /, "three free ");
}

export function bestReward(shop: Rules["shop"], points: number) {
  const choices = shop.filter(item => item.enabled).sort((a,b) => a.cost-b.cost);
  const affordable = choices.filter(item => item.cost <= points).at(-1);
  const reward = affordable ?? choices[0];
  if (!reward) return undefined;
  const gap = reward.cost - points;
  return {
    name: reward.name,
    caption: affordable ? "For " + reward.cost.toLocaleString("en-US") + " pts, get"
      : gap.toLocaleString("en-US") + (gap === 1 ? " more point" : " more points") + " to unlock",
  };
}

// Reception must distinguish an earned entitlement from a future or
// ineligible milestone, especially the first-package discount.
export function stampRewardProgress(m: Member, r: Rules, t: number) {
  const stamps = m.end > t ? m.stamps : 0;
  const target = stamps ? m.target : r.target;
  const milestones = (stamps ? m.milestones : r.milestones)
    .filter(g => g.enabled).sort((a,b) => a.stamp-b.stamp);
  const earned = m.gifts.filter(g => g.cycle === m.cycle && stamps > 0);
  const firstAvailable = available(m,t).some(g => g.type === "first");
  const blocked = milestones.filter(g => g.type === "first" && m.packs.length > 0 &&
    !earned.some(x => x.stamp === g.stamp));
  const upcoming = milestones.filter(g => g.stamp > stamps && g.stamp <= target &&
    !(g.type === "first" && (m.packs.length || firstAvailable)) &&
    !earned.some(x => x.stamp === g.stamp));
  return { stamps, target, upcoming, blocked, complete: stamps === target };
}

export function display(m: Member, r: Rules, t: number, zone?: string) {
  const gold = m.tier === "gold",
    d = r[m.tier],
    target = m.stamps ? m.target : r.target;
  const pack =
    m.packs.find((p) => occupiesSlot(p, t)) ?? m.packs.find((p) => !p.start);
  const points = balance(m,t);
  const ojaGold = gold && d.logo === "/brands/oja/logo.jpg";
  const waiting = ojaGold && pack && !pack.start && pack.frozenAt === undefined;
  const milestones = m.stamps ? m.milestones : r.milestones;
  // OJA shows the full milestone sequence. Eligibility stays in the award ledger.
  const standard = !gold && d.logo === "/brands/oja/logo.jpg";
  const rewards = milestones
    .filter((g) => g.enabled && (standard || !(g.type === "first" && m.packs.length)))
    .sort((a, b) => a.stamp - b.stamp);
  const next = rewards.find((g) => g.stamp > m.stamps);
  const offer = ojaGold ? bestReward(r.shop.filter(item => item.type !== "first" || !m.packs.length),points) : undefined;
  return {
    offer,
    ...d,
    gold,
    target,
    pack,
    rewards,
    label: gold ? "Points" : "Stamps",
    value: gold
      ? points.toLocaleString("en-US")
      : m.stamps + " / " + target,
    expiryLabel:
      waiting ? "Expires" : gold && pack && (!pack.start || pack.frozenAt !== undefined)
        ? "Validity"
        : "Expires",
    studioNote: offer ? offer.caption + " " + rewardPhrase(offer.name) : undefined,
    detail: ojaGold && pack
      ? (pack.sessions - pack.used) + (pack.sessions - pack.used === 1 ? " session left" : " sessions left")
      : gold
      ? pack
        ? (pack.frozenAt !== undefined
            ? "Frozen · "
            : !pack.start
              ? "Awaiting activation · "
              : "") +
          (pack.sessions - pack.used) +
          " of " +
          pack.sessions +
          " sessions left"
        : "No active package"
      : next
        ? standard ? "Stamp " + next.stamp + " · " + next.name : next.name + " · Stamp " + next.stamp
        : m.stamps === target
          ? "Cycle complete"
          : "Collect stamps",
    expiry: waiting ? "Awaiting activation" : gold ? (pack ? validity(pack, zone) : "—") : date(m.end, zone),
  };
}
