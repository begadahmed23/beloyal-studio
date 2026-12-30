export type Row = { day: string; hour: number; branch: string; cents: number; count: number };
export type Period = "today" | "7" | "30" | "month" | "all";

export function revenueSeries(rows: Row[], today: string, period: Period, month: string, branch: string) {
  const selected = rows.filter(r => !branch || r.branch === branch);
  const end = Date.parse(today+"T00:00:00Z");
  const keys = new Map<string,number>();
  if (period === "today") {
    for (let h=0; h<24; h++) keys.set(String(h).padStart(2,"0")+":00",0);
  } else if (period === "all") {
    const first = selected.reduce((d,r) => r.day < d ? r.day : d,today);
    const start = new Date(first.slice(0,7)+"-01T00:00:00Z");
    for (; +start<=end; start.setUTCMonth(start.getUTCMonth()+1)) keys.set(start.toISOString().slice(0,7),0);
  } else {
    const start = period==="month" ? Date.parse(month+"-01T00:00:00Z") : end-(Number(period)-1)*86400000;
    for (let d=start; d<=end; d+=86400000) {
      const day = new Date(d).toISOString().slice(0,10);
      if (period==="month" && !day.startsWith(month)) break;
      keys.set(day,0);
    }
  }
  let total=0, count=0;
  for (const row of selected) {
    if (period==="today" && row.day!==today) continue;
    const key = period==="today" ? String(row.hour).padStart(2,"0")+":00" : period==="all" ? row.day.slice(0,7) : row.day;
    if (!keys.has(key)) continue;
    keys.set(key,keys.get(key)!+row.cents);
    total+=row.cents;
    count+=row.count;
  }
  return { total,count,bars:Array.from(keys,([key,cents])=>({key,cents})) };
}
