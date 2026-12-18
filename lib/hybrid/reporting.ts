import { balance, local, status, type Member } from "./engine";

export type ReportMember = {
  id: string;
  name: string;
  memberNumber: string;
  phone?: string | null;
  instagram?: string | null;
  createdAt?: string;
  m: Member;
};
export const revenuePeriods = ["Today", "This week", "Last week", "Last 7 days", "This month", "Last month", "All time"] as const;
export const summaryPeriods = ["Today", "This week", "This month", "All time"] as const;
export type RevenuePeriod = typeof revenuePeriods[number];

function offsetDate(date: string, days: number) {
  const dt = new Date(date + "T00:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function revenueRange(now: number, zone: string, period: RevenuePeriod) {
  const today = local(now, zone);
  const month = today.slice(0, 7) + "-01";
  const previousEnd = offsetDate(month, -1);
  // Calendar weeks follow the Egyptian Saturday–Friday convention.
  const weekday = new Date(today + "T00:00:00Z").getUTCDay();
  const week = offsetDate(today, -(weekday + 1) % 7);
  const from = period === "Today" ? today
    : period === "This week" ? week
    : period === "Last week" ? offsetDate(week, -7)
    : period === "Last 7 days" ? offsetDate(today, -6)
    : period === "This month" ? month
    : period === "Last month" ? previousEnd.slice(0, 7) + "-01" : "";
  return { from, to: period === "Last month" ? previousEnd : period === "Last week" ? offsetDate(week, -1) : today };
}

export function revenueSummary(members: ReportMember[], now: number, zone: string) {
  const today = revenueRange(now, zone, "Today").from;
  const week = revenueRange(now, zone, "This week").from;
  const month = revenueRange(now, zone, "This month").from;
  const totals = { "Today": 0, "This week": 0, "This month": 0, "All time": 0 };
  for (const { m } of members) {
    for (const h of m.history) {
      if ((h.kind !== "purchase" && h.kind !== "single") || h.at > now) continue;
      const on = local(h.at, zone);
      if (on > today) continue;
      totals["All time"] += h.paid;
      if (on === today) totals.Today += h.paid;
      if (on >= week) totals["This week"] += h.paid;
      if (on >= month) totals["This month"] += h.paid;
    }
  }
  return totals;
}

export function revenueReport(members: ReportMember[], now: number, zone: string, period: RevenuePeriod) {
  const { from, to } = revenueRange(now, zone, period);
  const buckets = new Map<string, number>();
  const monthly = period === "All time";
  let packages = 0, singles = 0, packageSales = 0, singleSales = 0, discounts = 0;
  for (const { m } of members) {
    for (const h of m.history) {
      if (h.kind !== "purchase" && h.kind !== "single") continue;
      const on = local(h.at, zone);
      if (h.at > now || on < from || on > to) continue;
      if (h.kind === "purchase") { packages += h.paid; packageSales++; }
      else { singles += h.paid; singleSales++; }
      discounts += h.discount;
      const key = monthly ? on.slice(0, 7) : on;
      buckets.set(key, (buckets.get(key) ?? 0) + h.paid);
    }
  }
  if (!monthly) {
    for (let key = from; key <= to; key = offsetDate(key, 1)) {
      if (!buckets.has(key)) buckets.set(key, 0);
    }
  }
  return { from, to, packages, singles, packageSales, singleSales, discounts,
    total: packages + singles, trend: [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)) };
}

export const packageFilters = ["", "Active", "Awaiting activation", "Queued", "Frozen", "Expired", "Completed", "No package"] as const;
export type MemberFilters = {
  search: string;
  tier: string;
  packageStatus: string;
  joinedFrom: string;
  joinedTo: string;
  activity: string;
};

export const initialMemberFilters: MemberFilters = {
  search: "", tier: "", packageStatus: "", joinedFrom: "", joinedTo: "", activity: "",
};
export function filterReportMembers(members: ReportMember[], f: MemberFilters, now: number, zone: string) {
  const query = f.search.trim().toLowerCase();
  const digits = query.replace(/\D/g, "");
  const recent = offsetDate(local(now, zone), -29);
  return members.filter(({ m, ...u }) => {
    if (query && ![u.name, u.memberNumber, u.phone, u.instagram].some(x => x?.toLowerCase().includes(query))
      && !(digits.length >= 3 && u.phone?.replace(/\D/g, "").includes(digits))) return false;
    if (f.tier && m.tier !== f.tier) return false;
    if (f.packageStatus === "No package" ? m.packs.length !== 0 :
      f.packageStatus && !m.packs.some(p => status(p, now) === f.packageStatus)) return false;
    const joined = u.createdAt ? local(Date.parse(u.createdAt), zone) : "";
    if ((f.joinedFrom || f.joinedTo) && !joined) return false;
    if (f.joinedFrom && joined < f.joinedFrom) return false;
    if (f.joinedTo && joined > f.joinedTo) return false;
    if (f.activity === "never" && m.visits.length) return false;
    if (f.activity === "recent" && !m.visits.some(v => v.date >= recent)) return false;
    if (f.activity === "inactive" && (!m.visits.length || m.visits.some(v => v.date >= recent))) return false;
    return true;
  }).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

function cell(value: unknown) {
  if (value == null) return '""';
  let text = String(value);
  // Prevent spreadsheet formulas in member-entered fields, including leading whitespace.
  if (typeof value === "string" && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function customerCsv(members: ReportMember[], now: number, zone: string) {
  const header = ["member_number", "name", "phone", "instagram", "membership", "joined_date",
    "last_visit_date", "total_visits", "single_visits", "package_visits", "current_stamps", "points_balance",
    "packages_purchased", "package_statuses", "sessions_remaining_in_open_packages", "recorded_revenue_egp", "rewards_redeemed"];
  const rows = members.map(({ m, ...u }) => [
    u.memberNumber, u.name, u.phone ? "'" + u.phone : "", u.instagram, m.tier,
    u.createdAt ? local(Date.parse(u.createdAt), zone) : "", m.visits.at(-1)?.date ?? "",
    m.visits.length, m.visits.filter(v => !v.pack).length, m.visits.filter(v => !!v.pack).length,
    m.stamps, balance(m, now), m.packs.length, m.packs.map(p => status(p, now)).join("; "),
    m.packs.filter(p => ["Active", "Awaiting activation", "Queued", "Frozen"].includes(status(p, now)))
      .reduce((sum, p) => sum + p.sessions - p.used, 0),
    m.history.reduce((sum, h) => sum + h.paid, 0), m.gifts.filter(g => g.used).length,
  ]);
  return "\uFEFF" + [header, ...rows].map(row => row.map(cell).join(",")).join("\r\n");
}
