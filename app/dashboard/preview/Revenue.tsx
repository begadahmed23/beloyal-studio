"use client";
import { useState } from "react";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { revenueSeries, type Period, type Row } from "./series";

export default function Revenue({rows,branches,today,currency}:{
  rows:Row[]; branches:{id:string;name:string}[]; today:string; currency:string;
}) {
  const {arabic,dir}=useBeLoyalLanguage();
  const t=(en:string,ar:string)=>arabic?ar:en;
  const locale=t("en-GB","ar-EG");
  const money=new Intl.NumberFormat(locale,{style:"currency",currency,maximumFractionDigits:2,minimumFractionDigits:0});
  const fmt=(n:number)=>money.format(n/100);
  const [period,setPeriod]=useState<Period>("7");
  const [month,setMonth]=useState(today.slice(0,7));
  const [branch,setBranch]=useState("");
  const [focus,setFocus]=useState("");
  const names=new Map(branches.map(b=>[b.id,b.name]));
  for(const r of rows) if(!names.has(r.branch)) names.set(r.branch,t("Unassigned","بدون فرع"));
  const months=[...new Set([today.slice(0,7),...rows.map(r=>r.day.slice(0,7))])].sort().reverse();
  const {total,count,bars}=revenueSeries(rows,today,period,month,branch);
  const active=bars.find(b=>b.key===focus);
  const min=Math.min(0,...bars.map(b=>b.cents));
  const max=Math.max(0,...bars.map(b=>b.cents));
  const span=max-min||1;
  const label=(key:string)=>key.includes(":")?key:new Date((key.length===7?key+"-01":key)+"T00:00:00Z").toLocaleDateString(locale,{month:"short",year:key.length===7?"numeric":undefined,day:key.length===7?undefined:"numeric",timeZone:"UTC"});
  const periods: [Period,string][]=[["today",t("Today","اليوم")],["7",t("7 days","٧ أيام")],["30",t("30 days","٣٠ يوم")],["month",t("Month","الشهر")],["all",t("All time","الكل")]];
  const select="min-h-11 max-w-full rounded-xl border bg-card px-3 text-sm";
  return <section dir={dir} className="mx-auto min-w-0 max-w-5xl rounded-3xl border bg-card p-4 text-card-foreground sm:p-7">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-semibold">{t("Recorded revenue","الإيرادات المسجلة")}</h1>
      <select aria-label={t("Branch","الفرع")} className={select} value={branch} onChange={e=>{setBranch(e.target.value);setFocus("")}}>
        <option value="">{t("All branches","كل الفروع")}</option>
        {[...names].map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
    </div>
    <div className="my-5 flex flex-wrap items-center gap-2">
      <div className="grid w-full grid-cols-5 gap-1 rounded-2xl bg-secondary/60 p-1 sm:w-auto">
        {periods.map(([id,text])=><button key={id} aria-pressed={id===period} onClick={()=>{setPeriod(id);setFocus("")}}
          className="min-h-11 rounded-xl text-xs font-semibold hover:underline aria-pressed:bg-primary aria-pressed:text-primary-foreground sm:px-4">{text}</button>)}
      </div>
      {period==="month"&&<select className={select} aria-label={t("Month","الشهر")} value={month} onChange={e=>{setMonth(e.target.value);setFocus("")}}>
        {months.map(m=><option key={m} value={m}>{label(m)}</option>)}
      </select>}
    </div>
    <div className="flex flex-wrap items-end justify-between gap-2" aria-live="polite">
      <div><bdi className="text-3xl font-semibold tracking-tight tabular-nums">{fmt(total)}</bdi>
      <p className="mt-1 text-sm text-muted-foreground">{t("Transactions","العمليات")} · {count}</p></div>
      {active&&<p className="rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium text-primary">{label(active.key)} · <bdi>{fmt(active.cents)}</bdi></p>}
    </div>
    {count ? <>
      <div dir="ltr" className="mt-6 overflow-x-auto">
        <div style={{minWidth:bars.length*9}}>
          <div className="relative flex h-48 border-y bg-linear-to-b from-primary/5 to-transparent">
            <div className="absolute inset-x-0 border-t border-foreground/25" style={{bottom:-min/span*100+"%"}}/>
            {bars.map(({key,cents})=><button key={key} aria-label={label(key)+" "+fmt(cents)} aria-pressed={focus===key}
              onClick={()=>setFocus(key)} onMouseEnter={()=>setFocus(key)} onFocus={()=>setFocus(key)}
              className="relative flex-1 rounded-md focus-visible:outline-2 aria-pressed:bg-primary/10">
              <span className={`absolute inset-x-[12%] rounded-sm ${cents<0?"bg-destructive":"bg-primary"} ${focus&&focus!==key?"opacity-60":""}`}
                style={{bottom:(Math.min(0,cents)-min)/span*100+"%",height:Math.abs(cents)/span*100+"%"}}/>
            </button>)}
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted-foreground">{bars.map(({key},i)=>i===0||i===bars.length-1||(bars.length===7&&i===3)?<span key={key}>{label(key)}</span>:null)}</div>
        </div>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">{t("Select a bar for details. Refunds reduce revenue.","اختار عمود للتفاصيل. المبالغ المستردة بتتخصم من الإيرادات.")}</p>
    </>:<p className="mt-6 rounded-xl border border-dashed p-8 text-center text-sm">{t("No payments recorded for this period.","مفيش مدفوعات مسجلة للفترة دي.")}</p>}
  </section>
}
