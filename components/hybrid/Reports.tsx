"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { balance, status } from "@/lib/hybrid/engine";
import { customerCsv, filterReportMembers, initialMemberFilters, packageFilters, revenuePeriods,
  revenueReport, revenueSummary, summaryPeriods, type MemberFilters, type ReportMember, type RevenuePeriod } from "@/lib/hybrid/reporting";

const money = (n: number) => n.toLocaleString("en-EG", { maximumFractionDigits: 2 });

export function RevenueReport({ members, now, zone }: { members: ReportMember[]; now: number; zone: string }) {
  const [period, setPeriod] = useState<RevenuePeriod>("This month");
  const r = revenueReport(members, now, zone, period);
  const summary = revenueSummary(members, now, zone);
  const max = Math.max(1, ...r.trend.map(([, value]) => value));
  const sales = r.packageSales + r.singleSales;
  return <section className="box hy-report">
    <h3>Revenue</h3>
    <div className="hy-revenue-summary">
      {summaryPeriods.map(p => <button type="button" key={p} aria-pressed={period === p}
        className={period === p ? "active" : ""} onClick={() => setPeriod(p)}>
        <span>{p === "All time" ? "Total revenue" : p}</span><b>EGP {money(summary[p])}</b>
      </button>)}
    </div>
    <p className="hy-report-caption">Calendar weeks: Saturday–Friday · Studio local time</p>
    <div className="line"><h3>Revenue breakdown</h3><label>Period<select value={period} onChange={e => setPeriod(e.target.value as RevenuePeriod)}>
      {revenuePeriods.map(p => <option key={p}>{p}</option>)}
    </select></label></div>
    <p className="hy-report-caption">{r.from ? r.from + " – " : "Through "}{r.to} · EGP</p>
    <div className="hy-report-total"><span>Recorded revenue</span><strong>EGP {money(r.total)}</strong></div>
    <div className="gridx hy-report-metrics">
      <div><span>Packages</span><b>EGP {money(r.packages)}</b><span>{r.packageSales} purchases</span></div>
      <div><span>Single sessions</span><b>EGP {money(r.singles)}</b><span>{r.singleSales} purchases</span></div>
      <div><span>Discounts applied</span><b>EGP {money(r.discounts)}</b></div>
      <div><span>Average purchase</span><b>EGP {money(sales ? r.total / sales : 0)}</b></div>
    </div>
    <h3>{period === "All time" ? "Monthly revenue" : "Daily revenue"}</h3>
    {r.trend.length ? <div className="hy-revenue-trend">
      {r.trend.map(([on, value]) => <div className="hy-trend-row" key={on}>
        <span>{on}</span><div className="hy-trend-track"><div style={{ width: (100 * value / max) + "%" }} /></div>
        <b>{money(value)}</b>
      </div>)}
    </div> : <p>No recorded sales in this period.</p>}
    <p className="hy-report-caption">Based on recorded package and single-session purchases, after discounts. Reversed transactions are excluded from their original sale period.</p>
  </section>;
}

export function CustomerData({ members, now, zone, titles }: { members: ReportMember[]; now: number; zone: string; titles: { standard: string; gold: string } }) {
  const [filters, setFilters] = useState<MemberFilters>(initialMemberFilters);
  const [page, setPage] = useState(0);
  const matched = filterReportMembers(members, filters, now, zone);
  const visible = matched.slice(page * 50, (page + 1) * 50);
  function change<K extends keyof MemberFilters>(key: K, value: MemberFilters[K]) {
    setFilters(f => ({ ...f, [key]: value }));
    setPage(0);
  }
  function download() {
    const url = URL.createObjectURL(new Blob([customerCsv(matched, now, zone)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "hybrid-customers-" + new Date(now).toISOString().slice(0, 10) + ".csv";
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="box hy-report">
    <div className="line"><div><h3>Customer data</h3><p>{matched.length} of {members.length} members</p></div>
      <button className="active" disabled={!matched.length} onClick={download}><Download size={16} /> Download {matched.length} CSV</button>
    </div>
    <div className="gridx">
      <label>Search<input value={filters.search} placeholder="Name, phone or member number" onChange={e => change("search", e.target.value)} /></label>
      <label>Membership<select value={filters.tier} onChange={e => change("tier", e.target.value)}>
        <option value="">All memberships</option><option value="standard">{titles.standard}</option><option value="gold">{titles.gold}</option>
      </select></label>
      <label>Package status<select value={filters.packageStatus} onChange={e => change("packageStatus", e.target.value)}>
        {packageFilters.map(p => <option value={p} key={p}>{p || "Any status"}</option>)}
      </select></label>
      <label>Visit activity<select value={filters.activity} onChange={e => change("activity", e.target.value)}>
        <option value="">All activity</option><option value="recent">Visited in last 30 days</option><option value="inactive">Not visited in last 30 days</option><option value="never">Never visited</option>
      </select></label>
      <label>Joined from<input type="date" value={filters.joinedFrom} max={filters.joinedTo || undefined} onChange={e => change("joinedFrom", e.target.value)} /></label>
      <label>Joined through<input type="date" value={filters.joinedTo} min={filters.joinedFrom || undefined} onChange={e => change("joinedTo", e.target.value)} /></label>
    </div>
    <button className="quiet" onClick={() => { setFilters(initialMemberFilters); setPage(0); }}>Reset filters</button>
    <p className="hy-report-caption">The CSV contains all matching members, not just this page, including contact details, loyalty balances, visits, package status and recorded spending.</p>
    {!visible.length && <p>No members match these filters.</p>}
    {visible.map(u => <div className="hy-data-row" key={u.id}>
      <div><b>{u.name}</b><span>{u.memberNumber} · {titles[u.m.tier]}</span><span>{[u.phone, u.instagram].filter(Boolean).join(" · ")}</span></div>
      <div><b>{u.m.tier === "gold" ? balance(u.m, now) + " pts" : u.m.stamps + " stamps"}</b><span>{u.m.visits.length} visits · {u.m.packs.length} packages</span>
        <span>{[...new Set(u.m.packs.map(p => status(p, now)))].join(" · ") || "No package"}</span></div>
    </div>)}
    {matched.length > 50 && <div className="line"><button disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button>
      <span>Page {page + 1} of {Math.ceil(matched.length / 50)}</span><button disabled={(page + 1) * 50 >= matched.length} onClick={() => setPage(p => p + 1)}>Next</button></div>}
  </section>;
}
