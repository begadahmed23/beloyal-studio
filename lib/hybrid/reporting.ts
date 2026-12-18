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

type History = Member["history"][number];

export function revenuePeriods(now: number, zone: string) {
  const today = local(now, zone);
  // Calendar arithmetic on the local date, not on a 24-hour interval
  // (which would be incorrect on daylight-saving transitions).
  const date = new Date(today + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return { today, week: date.toISOString().slice(0, 10), month: today.slice(0, 7) + "-01" };
}

export function salesSummary(history: History[], zone: string, start = "", end = "", branch = "") {
  let singles = 0, packages = 0, singleSales = 0, packageSales = 0, discounts = 0;
  for (const h of history) {
    if (h.kind !== "single" && h.kind !== "purchase") continue;
    if (branch && h.branch !== branch) continue;
    const date = local(h.at, zone);
    if ((start && date < start) || (end && date > end)) continue;
    if (h.kind === "single") {
      singles++;
      singleSales += h.paid;
    } else {
      packages++;
      packageSales += h.paid;
    }
    discounts += h.discount;
  }
  return { singles, packages, singleSales, packageSales, discounts, total: singleSales + packageSales };
}

export function packageFilter(m: Member, t: number, filter: string) {
  if (!filter) return true;
  const current = m.packs.some(p => ["Active", "Frozen", "Awaiting activation", "Queued"].includes(status(p, t)));
  if (filter === "current") return current;
  if (filter === "none") return !current;
  return m.packs.some(p => status(p, t) === filter);
}

function csvCell(value: string | number | null | undefined) {
  let cell = String(value ?? "");
  // Escape spreadsheet formula injection from member-supplied text.
  if (typeof value === "string" && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(cell)) cell = "'" + cell;
  return '"' + cell.replaceAll('"', '""') + '"';
}

export function customerCsv(members: ReportMember[], t: number, zone: string, titles: { standard: string; gold: string }) {
  const header = ["Member number", "Name", "Phone", "Instagram", "Joined", "Membership", "Stamps", "Points balance", "Package status", "Remaining sessions (current packages)", "Total visits", "Last visit", "Total paid (EGP)"];
  const rows = members.map(({ m, ...u }) => {
    const current = m.packs.filter(p => ["Active", "Frozen", "Awaiting activation", "Queued"].includes(status(p, t)));
    return [
      u.memberNumber, u.name, u.phone ? "'" + u.phone : "", u.instagram,
      u.createdAt ? local(Date.parse(u.createdAt), zone) : "", titles[m.tier], m.stamps,
      balance(m, t), current.map(p => status(p, t)).join("; ") || "No current package",
      current.reduce((n, p) => n + (p.sessions - p.used), 0), m.visits.length,
      m.visits.length ? local(m.visits.at(-1)!.at, zone) : "",
      salesSummary(m.history, zone).total,
    ];
  });
  return "\uFEFF" + [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n");
}
