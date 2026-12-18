import type { Rules, Command } from "./rules";
export const day = 86400000;
// Replays format a date for every historical event. Reuse the immutable formatter per timezone.
const localFormatters = new Map<string, Intl.DateTimeFormat>();
export function local(t: number, zone: string) {
  let formatter = localFormatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    });
    if (localFormatters.size >= 32) localFormatters.clear();
    localFormatters.set(zone, formatter);
  }
  return formatter.format(t);
}
function expires(t: number, months: number) {
  const d = new Date(t),
    n = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months + 1, 0);
  d.setUTCDate(Math.min(n, d.getUTCDate()));
  return +d;
}
export class Conflict extends Error {}
export function check(
  condition: unknown,
  message = "Invalid request",
): asserts condition {
  if (!condition) throw new Conflict(message);
}
export type Pack = Rules["packages"][number] & {
  key: string;
  at: number;
  used: number;
  start: number;
  end: number;
  onVisit: boolean;
  queued?: boolean;
  frozenAt?: number;
  paid: number;
  points: number;
  bonus: number;
};
type Gift = Omit<Rules["milestones"][number], "stamp"> & {
  key: string;
  stamp?: number;
  cycle: string;
  at: number;
  end: number;
  used: string;
  cost: number;
};
export type Entry = {
  key: string;
  who: string;
  at: number;
  branch: string;
  actor: string;
  // Older events have no marker and must retain their original points rules.
  standardReferralStamps?: boolean;
  // Internal, immutable settings event. Public checkout cannot create notices.
  stampRevision?: boolean;
  op: Command;
  r: Rules;
  zone: string;
};
type Visit = { at: number; key: string; pack: string; date: string };
export type Member = {
  tier: "standard" | "gold";
  cycle: string;
  stamps: number;
  end: number;
  target: number;
  milestones: Rules["milestones"];
  packs: Pack[];
  visits: Visit[];
  gifts: Gift[];
  ref: string;
  referralStamps: {key: string; at: number; count: number; source: "friendVisit" | "friendPackage"}[];
  lots: {
    key: string;
    source: string;
    at: number;
    end: number;
    total: number;
    left: number;
  }[];
  debits: { key: string; lot: string; amount: number }[];
  message: string;
  history: {
    key: string;
    at: number;
    kind: string;
    paid: number;
    discount: number;
    before: string;
    after: string;
    pack: string;
    bonus: number;
    actor: string;
    branch: string;
    reason?: string;
    originalEnd?: number;
    adjustedEnd?: number;
    frozenMs?: number;
  }[];
};
export function empty(): Member {
  return {
    tier: "standard",
    stamps: 0,
    end: 0,
    target: 0,
    cycle: "",
    milestones: [],
    packs: [],
    visits: [],
    gifts: [],
    ref: "",
    referralStamps: [],
    lots: [],
    debits: [],
    message: "",
    history: [],
  };
}
export function balance(m: Member, t: number) {
  return m.lots.reduce((n, l) => n + (l.end > t ? l.left : 0), 0);
}
export function status(p: Pack, t: number) {
  return !p.start
    ? p.queued
      ? "Queued"
      : "Awaiting activation"
    : p.frozenAt !== undefined
      ? "Frozen"
      : p.used === p.sessions
        ? "Completed"
        : p.end <= t
          ? "Expired"
          : "Active";
}
export function occupiesSlot(p: Pack, t: number) {
  const state = status(p, t);
  return state === "Active" || state === "Frozen";
}
export function isException(kind: string) {
  return ["freeze", "resume", "extend"].includes(kind);
}
function start(p: Pack, t: number) {
  p.queued = false;
  p.start = t;
  p.end = t + p.days * day;
}
export function advance(m: Member, t: number) {
  if (m.end <= t) {
    m.stamps = 0;
    m.end = 0;
  }
  for (const [i, p] of m.packs.entries()) {
    if (!p.start && i) {
      const prior = m.packs[i - 1];
      p.queued = occupiesSlot(prior, t);
      if (!p.onVisit && status(prior, t) === "Expired") start(p, prior.end);
    }
  }
}
export function available(m: Member, t: number) {
  return m.gifts.filter(
    (g) => !g.used && g.end > t && (g.type !== "first" || !m.packs.length),
  );
}
// Shared by the checkout estimate and the committed ledger. Referral points
// belong to a different member and never enter this purchase total.
export function packageEarnings(
  m: Member,
  r: Rules,
  p: Rules["packages"][number],
  t: number,
) {
  const prev = m.packs.at(-1),
    current = m.packs.find((x) => occupiesSlot(x, t));
  const base = Math.floor((p.price * r.rate) / 100);
  const bonuses: Rules["bonuses"] = [];
  const add = (kind: string, n: number) =>
    bonuses.push(
      ...r.bonuses.filter(
        (b) => b.enabled && b.kind === kind && n >= b.threshold,
      ),
    );
  if (!prev) add("first", p.sessions);
  else {
    const legacy = "earlyCompleted" in r && r.earlyCompleted === true;
    if (
      (current &&
        current.used < current.sessions &&
        current.end > (current.frozenAt ?? t)) ||
      (legacy && prev.end > t)
    )
      add("renew", p.sessions);
    if (p.sessions > prev.sessions) add("upgrade", p.sessions - prev.sessions);
  }
  return { base, bonuses, total: bonuses.reduce((n, b) => n + b.amount, base) };
}
export function receptionRemaining(
  m: Member,
  r: Rules,
  t: number,
  zone: string,
) {
  const today = local(t, zone);
  const used = m.history
    .filter((h) => h.kind === "award" && local(h.at, zone) === today)
    .reduce((sum, h) => sum + h.bonus, 0);
  return Math.max(0, (r.receptionDailyLimit ?? 0) - used);
}
// Every earned gift is an immutable entitlement with its own original expiry.
function unlockStampReward(m: Member, reward: Rules["milestones"][number], t: number, key: string, notices: string[], r: Rules) {
  if (!reward.enabled ||
      m.gifts.some(g => g.cycle === m.cycle && g.stamp === reward.stamp) ||
      (reward.type === "first" && (m.packs.length || available(m, t).some(g => g.type === "first"))))
    return;
  m.gifts.push({
    ...reward, key, cycle: m.cycle, at: t, end: m.end, used: "", cost: 0,
  });
  notices.push(r.messages.gift + " · " + reward.name);
}

// Visits and referral credits use the same cycle, expiry and gift rules.
function addStamp(m: Member, r: Rules, t: number, key: string, notices: string[], visit = true) {
  if (!m.stamps || m.stamps === m.target) {
    m.cycle = key;
    m.target = r.target;
    m.stamps = 0;
    m.end = t + day * r.cycleDays;
    m.milestones = r.milestones;
  }
  m.stamps++;
  if (visit) notices.push(r.messages.single + " · " + m.stamps + "/" + m.target);
  for (const reward of m.milestones)
    if (reward.stamp === m.stamps)
      unlockStampReward(m, reward, t, key + ":stamp", notices, r);
}

export function hasOpenStampCycle(m: Member, t: number) {
  return m.end > t && m.stamps > 0 && m.stamps < m.target;
}

// Apply a saved programme revision to an unfinished cycle exactly once during
// journal replay. Completed cycles are not reused; excess stamps roll forward
// without extending the expiry of points/stamps that were already earned.
function reviseStampCycle(m: Member, r: Rules, t: number, key: string, notices: string[]) {
  if (!hasOpenStampCycle(m, t)) return;
  let remaining = m.stamps, index = 0, completed = 0;
  const oldMilestones = m.milestones;
  const earned = m.gifts.filter(g => g.cycle === m.cycle);
  // An existing gift at a slot is never replaced. If an identical reward has
  // moved from a previously earned slot, do not award it twice for the move.
  const moved = (reward: Rules["milestones"][number]) =>
    !oldMilestones.some(x => x.enabled && x.stamp === reward.stamp && x.type === reward.type && x.name === reward.name && x.value === reward.value) &&
    earned.some(x => x.type === reward.type && x.name === reward.name && x.value === reward.value);
  m.target = r.target;
  m.milestones = r.milestones.map(reward => moved(reward) ? { ...reward, enabled: false } : reward);
  while (remaining > 0) {
    m.stamps = Math.min(remaining, m.target);
    for (const reward of [...m.milestones].sort((a,b) => a.stamp-b.stamp))
      if (reward.stamp <= m.stamps)
        unlockStampReward(m, reward, t, key + ":r:" + index + ":" + reward.stamp, notices, r);
    remaining -= m.stamps;
    if (m.stamps === m.target) completed++;
    if (!remaining) break;
    // A genuine new cycle funded by overflow. Retain the original expiry.
    index++;
    m.cycle = key + ":carry:" + index;
    m.milestones = r.milestones;
  }
  notices.unshift("Stamp rules updated · " +
    (completed && index ? completed + (completed === 1 ? " cycle completed · " : " cycles completed · ") : "") +
    m.stamps + "/" + m.target + " stamps");
}

export function replay(events: Entry[], now: number) {
  const people = new Map<string, Member>();
  function member(id: string) {
    if (!people.has(id)) people.set(id, empty());
    return people.get(id)!;
  }
  const reversed = new Set<string>();
  const seen = new Map<string, Entry>();
  for (const e of events) {
    check(!seen.has(e.key), "Duplicate transaction");
    if (e.op.kind === "reverse") {
      const k = e.op.target!,
        old = seen.get(k);
      check(
        e.op.reason &&
          old &&
          old.who === e.who &&
          !["join", "reverse", "notice"].includes(old.op.kind) &&
          !isException(old.op.kind) &&
          !reversed.has(k),
        "Cannot reverse this transaction",
      );
      reversed.add(k);
    }
    seen.set(e.key, e);
  }
  const singleStampPaid = new Set<string>();
  for (const { key, who, op: c, r, at: t, actor, branch, zone, standardReferralStamps, stampRevision } of events) {
    const m = member(who);
    advance(m, t);
    const before = m.tier,
      kind = c.kind,
      date = local(t, zone),
      msg = r.messages;
    const row: Member["history"][number] = {
      key,
      at: t,
      kind,
      paid: 0,
      discount: 0,
      before,
      after: before as string,
      pack: "",
      bonus: 0,
      actor,
      branch,
      reason: c.reason,
    };
    if (reversed.has(key)) {
      m.history.push({ ...row, kind: "Reversed " + kind });
      continue;
    }
    const prev = m.packs.at(-1),
      current = m.packs.find((p) => occupiesSlot(p, t)),
      queued = m.packs.find((p) => !p.start);
    const notices: string[] = [];
    function earn(person: Member, source: string, n: number) {
      if (!n) return;
      person.lots.push({
        key: key + ":" + source,
        source,
        at: t,
        end: expires(t, r.months),
        total: n,
        left: n,
      });
      if (person !== m) person.message = msg.bonus + " +" + n;
      else if (source !== "base") {
        row.bonus += n;
        notices.push(msg.bonus + " +" + n);
      }
    }
    function bonus(type: string, count = 1) {
      for (const b of r.bonuses)
        if (
          b.enabled &&
          b.kind === type &&
          (type === "monthly" ? count === b.threshold : count >= b.threshold)
        ) {
          if (type.startsWith("friend") && !m.ref) continue;
          earn(
            type.startsWith("friend") ? member(m.ref) : m,
            type + (type === "monthly" ? b.threshold : ""),
            b.amount,
          );
        }
    }
    function referral(type: "friendVisit" | "friendPackage", sessions = 1) {
      if (!m.ref) return;
      const referrer = member(m.ref);
      const single = type === "friendVisit";
      if (single && singleStampPaid.has(who)) return;
      if (standardReferralStamps && referrer.tier === "standard") {
        if (single && m.visits.some(v => !v.pack)) return;
        if (!r.bonuses.some(b => b.enabled && b.kind === type)) return;
        if (single) singleStampPaid.add(who);
        advance(referrer, t);
        const count = single ? 1 : 2;
        const updates: string[] = [];
        for (let i = 0; i < count; i++) {
          addStamp(referrer, r, t, key + ":ref:" + i, updates, false);
        }
        referrer.referralStamps.push({ key, at: t, count, source: type });
        referrer.message = [
          single ? "Friend’s first single · +1 stamp" : "Friend’s first package · +2 stamps",
          ...updates,
        ].join(" · ");
        return;
      }
      if (single && (row.discount || m.visits.some(v =>
        !v.pack && m.history.some(h => h.key === v.key && !h.discount)))) return;
      bonus(type, sessions);
    }
    function spend(n: number) {
      check(
        balance(m, t) >= n,
        "Insufficient unexpired points. Reverse dependent redemptions first.",
      );
      for (const l of [...m.lots].sort((a, b) => a.end - b.end)) {
        if (l.end <= t || !l.left || !n) continue;
        const amount = Math.min(n, l.left);
        l.left -= amount;
        n -= amount;
        m.debits.push({ key, lot: l.key, amount });
      }
    }
    if (kind === "refer" || (kind === "join" && c.target)) {
      check(
        c.target && !m.ref && !m.packs.length && !m.visits.length,
        "Referral must precede visits and purchases",
      );
      for (let id = c.target; id; id = member(id).ref)
        check(id !== who, "Circular referral");
      m.ref = c.target;
    }
    if (kind === "tier") {
      check(c.tier && c.tier !== before, "Select another tier");
      m.tier = c.tier;
      notices.push(msg.tier + " · " + r[m.tier].title);
    }
    if (kind === "notice") {
      check(c.reason);
      if (stampRevision) reviseStampCycle(m, r, t, key, notices);
      else notices.push(c.reason);
    }
    if (kind === "reverse") notices.push("Correction recorded");
    if (isException(kind)) {
      check(
        r.packageExceptions || kind === "resume",
        "Package exceptions are disabled",
      );
      check(
        current && current.key === c.target && (kind!=="extend"||c.reason?.trim()),
        "Choose the current package. Extensions require a reason.",
      );
      row.pack = current.key;
      row.originalEnd = current.end;
      if (kind === "freeze") {
        check(current.frozenAt === undefined, "Package is already frozen");
        current.frozenAt = t;
        notices.push(r.freezeMessage + " · Validity paused");
      } else if (kind === "resume") {
        check(
          current.frozenAt !== undefined && t >= current.frozenAt,
          "Package is not frozen",
        );
        row.frozenMs = t - current.frozenAt;
        current.end += row.frozenMs;
        delete current.frozenAt;
        notices.push(
          r.resumeMessage + " · Expires " + local(current.end, zone),
        );
      } else {
        check(
          c.days && c.days > 0 && Number.isInteger(c.days),
          "Enter whole days to add",
        );
        current.end += c.days * day;
        notices.push(
          r.extendMessage +
            " · +" +
            c.days +
            " days" +
            (current.frozenAt === undefined
              ? " · Expires " + local(current.end, zone)
              : " · Still frozen"),
        );
      }
      row.adjustedEnd = current.end;
    }
    if (kind === "award") {
      check(
        c.reason &&
          c.amount &&
          c.amount > 0 &&
          c.amount <= receptionRemaining(m, r, t, zone),
        "Enter a reason and an amount within the daily reception limit",
      );
      earn(m, "reception", c.amount);
    }
    if (kind === "adjust") {
      check(c.amount && c.reason);
      if (c.amount < 0) spend(-c.amount);
      else earn(m, "adjustment", c.amount);
    }
    if (kind === "attend" || kind === "single")
      check(
        c.repeat || !m.visits.some((v) => v.date === date),
        "Confirm another session today",
      );
    if (kind === "single" || kind === "purchase" || kind === "redeem") {
      const p = r.packages[c.index ?? -1];
      if (kind === "purchase")
        check(
          p?.enabled && !queued,
          "Unavailable package or renewal already queued",
        );
      const price =
        kind === "single" ? c.price : kind === "purchase" ? p.price : 0;
      check(price !== undefined && (!c.discount || kind !== "redeem"));
      let cut = c.discount;
      const gifts = c.gifts.map((id) =>
        available(m, t).find((g) => g.key === id),
      );
      for (const [i, index] of c.shop.entries()) {
        const s = r.shop[index];
        check(s?.enabled, "Reward unavailable");
        spend(s.cost);
        const g = {
          ...s,
          key: key + ":store" + i,
          cycle: "",
          at: t,
          end: 0,
          used: "",
        };
        m.gifts.push(g);
        gifts.push(g);
      }
      if (kind === "redeem") check(gifts.length, "Select a reward");
      let first = false;
      for (const g of gifts) {
        check(g && !g.used, "Reward already used or expired");
        if (g.type === "first") {
          check(!first && !prev && kind === "purchase", "First package only");
          first = true;
        }
        if (g.type === "single")
          check(kind === "single", "Use with a paid single");
        if (g.type === "package")
          check(kind === "purchase", "Use at package checkout");
        if (["first", "single"].includes(g.type))
          cut += Math.round((price * g.value) / 100);
        else if (g.type === "package") cut += g.value;
        else check(kind === "redeem", "Redeem separately");
        g.used = key;
      }
      check(
        cut <= price && (kind !== "single" || cut < price),
        "Invalid discount",
      );
      row.paid = price - cut;
      row.discount = cut;
      if (kind === "redeem") notices.push(msg.redeem);
      if (kind === "purchase") {
        m.tier = "gold";
        const { base: points, bonuses } = packageEarnings(m, r, p, t);
        earn(m, "base", points);
        notices.push(
          (prev ? msg.renew : msg.purchase) +
            " · " +
            p.sessions +
            " sessions · +" +
            points,
        );
        for (const b of bonuses) earn(m, b.kind, b.amount);
        if (!prev) referral("friendPackage", p.sessions);
        const pack = {
          ...p,
          key,
          at: t,
          used: 0,
          start: 0,
          end: 0,
          queued: !!current,
          onVisit: current ? r.queueOnVisit : r.firstOnVisit,
          paid: row.paid,
          points,
          bonus: row.bonus,
        };
        if (!current && !pack.onVisit) start(pack, t);
        if (!pack.start)
          notices.push(current ? "Queued" : "Awaiting activation");
        m.packs.push(pack);
        row.pack = key;
      }
    }
    if (kind === "single" || (kind === "join" && r.welcomeOnJoin)) {
      m.tier = "standard";
      if (kind === "single") {
        referral("friendVisit");
        m.visits.push({ key, at: t, date, pack: "" });
      }
      addStamp(m, r, t, key, notices);
    }
    if (kind === "attend") {
      const p = current || queued;
      check(p && c.target === p.key, "Refresh package before attendance");
      check(
        p.frozenAt === undefined,
        "Package frozen. Resume it before recording attendance.",
      );
      if (!p.start) {
        check(!p.queued, "Finish the current package first");
        start(p, t);
        if (r.activationMessage)
          notices.push(
            r.activationMessage + " · Expires " + local(p.end, zone),
          );
      }
      check(p.used < p.sessions && p.end > t);
      m.tier = "gold";
      p.used++;
      row.pack = p.key;
      m.visits.push({ key, at: t, date, pack: p.key });
      notices.push(msg.attend + " · " + (p.sessions - p.used) + " left");
      bonus(
        "monthly",
        m.visits.filter(
          (v) => v.pack && v.date.slice(0, 7) === date.slice(0, 7),
        ).length,
      );
      if (p.used === p.sessions && queued && queued !== p && !queued.onVisit)
        start(queued, t);
    }
    if (kind !== "tier" && before !== m.tier)
      notices.push(msg.tier + " · " + r[m.tier].title);
    row.after = m.tier;
    m.history.push(row);
    if (notices.length) m.message = notices.join(" · ");
  }
  for (const m of people.values()) advance(m, now);
  return people;
}
