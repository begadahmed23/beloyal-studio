import { balance, occupiesSlot, type Pack, type Member } from "./engine";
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
const studioNotes = [
  "A little time just for you.",
  "That post-Pilates glow suits you.",
  "Tiny pulses, big smiles.",
  "You made time for yourself today.",
  "Slow moves count, too.",
  "Grip socks on, world off.",
  "A little stretch, a little reset.",
  "See you on the reformer.",
];

export function display(m: Member, r: Rules, t: number, zone?: string) {
  const gold = m.tier === "gold",
    d = r[m.tier],
    target = m.stamps ? m.target : r.target;
  const pack =
    m.packs.find((p) => occupiesSlot(p, t)) ?? m.packs.find((p) => !p.start);
  const last = m.packs.at(-1);
  const ojaGold = gold && d.logo === "/brands/oja/logo.jpg";
  const waiting = ojaGold && pack && !pack.start && pack.frozenAt === undefined;
  const milestones = m.stamps ? m.milestones : r.milestones;
  const firstOnly = !gold && m.packs.length > 0
    ? milestones.find(g => g.enabled && g.type === "first" && g.stamp > m.stamps)
    : undefined;
  const rewards = milestones
    .filter((g) => g.enabled && !(g.type === "first" && m.packs.length))
    .sort((a, b) => a.stamp - b.stamp);
  const next = rewards.find((g) => g.stamp > m.stamps);
  return {
    ...d,
    gold,
    target,
    pack,
    rewards,
    skippedFirst: firstOnly && next && firstOnly.stamp < next.stamp
      ? "Stamp " + firstOnly.stamp + " was for the first package only"
      : undefined,
    label: gold ? "Points" : "Stamps",
    value: gold
      ? balance(m, t).toLocaleString("en-US")
      : m.stamps + " / " + target,
    expiryLabel:
      waiting ? "Expires" : gold && pack && (!pack.start || pack.frozenAt !== undefined)
        ? "Validity"
        : "Expires",
    studioNote: !ojaGold ? undefined
      : !pack ? (last && last.used === last.sessions ? "You did it. Take a bow!" : "See you at the studio.")
      : pack.frozenAt !== undefined ? "Take your time. We’ll be here."
      : studioNotes[pack.used % studioNotes.length],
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
        ? next.name + " · Stamp " + next.stamp
        : m.stamps === target
          ? "Cycle complete"
          : "Collect stamps",
    expiry: waiting ? "Awaiting activation" : gold ? (pack ? validity(pack, zone) : "—") : date(m.end, zone),
  };
}
