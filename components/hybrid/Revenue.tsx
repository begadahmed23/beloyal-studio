"use client";
import { useState } from "react";
import type { Member } from "@/lib/hybrid/engine";
import { revenuePeriods, salesSummary } from "@/lib/hybrid/reporting";

const money = (n: number) => new Intl.NumberFormat("en-EG", {
  minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format(n) + " EGP";

export function Revenue({ history, now, zone, locations, compact = false, open }: {
  history: Member["history"]; now: number; zone: string;
  locations: { id: string; name: string }[]; compact?: boolean; open?: () => void;
}) {
  const bounds = revenuePeriods(now, zone);
  const [period, setPeriod] = useState("month");
  const [from, setFrom] = useState(bounds.month);
  const [to, setTo] = useState(bounds.today);
  const [branch, setBranch] = useState("");
  const periods = [
    { key: "today", label: "Today", from: bounds.today },
    { key: "week", label: "This week", from: bounds.week },
    { key: "month", label: "This month", from: bounds.month },
    { key: "all", label: "All time", from: "" },
  ];
  const selected = periods.find(p => p.key === period);
  const invalid = period === "custom" && (!from || !to || from > to);
  const result = salesSummary(history, zone, selected?.from ?? from, period === "custom" ? to : bounds.today, branch);
  return <section className="box hy-revenue">
    <div className="line"><h3>Revenue</h3>{compact && <button className="quiet" onClick={open}>View breakdown</button>}</div>
    <p className="hy-muted">Recorded sales after discounts and excluding reversed transactions. Week starts Monday.</p>
    <div className="revenue-grid">
      {periods.map(p => <button key={p.key} type="button" aria-pressed={!compact && period === p.key}
        className={!compact && period === p.key ? "active" : ""}
        onClick={() => compact ? open?.() : setPeriod(p.key)}>
        <span>{p.label}</span><b>{money(salesSummary(history, zone, p.from, bounds.today, branch).total)}</b>
      </button>)}
    </div>
    {!compact && <>
      <div className="filters revenue-filters">
        <label>Period<select value={period} onChange={e => setPeriod(e.target.value)}>
          {periods.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}<option value="custom">Custom dates</option>
        </select></label>
        {locations.length > 1 && <label>Branch<select value={branch} onChange={e => setBranch(e.target.value)}>
          <option value="">All branches</option>{locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select></label>}
        {period === "custom" && <>
          <label>From<input aria-label="From date" type="date" value={from} max={bounds.today} onChange={e => setFrom(e.target.value)}/></label>
          <label>To<input aria-label="To date" type="date" value={to} max={bounds.today} onChange={e => setTo(e.target.value)}/></label>
        </>}
      </div>
      {invalid ? <p role="alert">Choose a valid date range.</p> : <div className="revenue-grid">
        <div><span>Net recorded revenue</span><b>{money(result.total)}</b></div>
        <div><span>Single sessions · {result.singles} sales</span><b>{money(result.singleSales)}</b></div>
        <div><span>Packages · {result.packages} sales</span><b>{money(result.packageSales)}</b></div>
        <div><span>Discounts given</span><b>{money(result.discounts)}</b></div>
      </div>}
    </>}
  </section>;
}
