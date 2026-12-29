"use client";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { currency } from "@/lib/business/jordan";
import {useCafeTheme} from "@/components/theme/CafeThemeProvider";
import { useEffect, useState } from "react";
type Item = { purchaseItem?: string; id: string; date: string; amount: number; location: string };
type History = { total: number; purchaseCount: number; recent: Item[] };
export default function CustomerSpendingHistory({ customerId, active }: { customerId: string; active: boolean }) {
  const {cafe}=useCafeTheme();
  const { arabic } = useBeLoyalLanguage();
  const jo = currency(cafe.slug) === "JOD";
  const ar = jo && arabic;
  const unit = ar ? "د.أ" : currency(cafe.slug);
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    fetch("/api/spending/customer/" + encodeURIComponent(customerId), { cache: "no-store" })
      .then(async r => { if (!r.ok) throw new Error("Unable to load spending history"); return r.json() as Promise<History>; })
      .then(data => { if (!cancelled) { setHistory(data); setError(""); } })
      .catch(() => { if (!cancelled) setError("Spending history unavailable"); });
    return () => { cancelled = true; };
  }, [customerId, active]);
  return <section className="rounded-2xl border p-4">
    <h3 className="font-semibold">{ar ? "مدفوعات الزبون" : "Recorded customer spending"}</h3>
    <p className="mt-1 text-xs opacity-60">{ar ? "هون بتشوف المبالغ المسجّلة مع الأختام لآخر ٢٠ عملية." : "Only amounts entered when stamps were added. Older or skipped amounts are excluded."}</p>
    {!history && !error && <p className="mt-3 text-sm opacity-60">{ar ? "جاري التحميل…" : "Loading..."}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-500">{ar ? "تعذّر تحميل المدفوعات" : error}</p>}
    {history && <>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2"><strong className="text-xl">{history.total.toLocaleString(jo ? "en-JO" : "en-EG", jo ? {minimumFractionDigits:2} : {})} {unit}</strong><span className="text-xs opacity-60">{history.purchaseCount} {ar ? "عملية مسجّلة" : "recorded purchases"}</span></div>
      <div className="mt-3 max-h-48 space-y-2 overflow-y-auto">{history.recent.map(item => <div key={item.id} className="flex justify-between gap-3 border-t pt-2 text-xs"><span className="min-w-0 break-words">
        {item.purchaseItem && <strong className="block">{cafe.businessType === "BARBERSHOP" ? (ar ? "الخدمة" : "Service") : (ar ? "المنتج" : "Product")} · <bdi>{item.purchaseItem}</bdi></strong>}
        {new Date(item.date).toLocaleDateString("en-GB")}{jo && item.location === "Unassigned" ? "" : " · " + item.location}</span><span className="shrink-0 font-medium">{item.amount.toLocaleString(jo ? "en-JO" : "en-EG", jo ? {minimumFractionDigits:2} : {})} {unit}</span></div>)}</div>
      {!history.recent.length && <p className="mt-3 text-xs opacity-60">{ar ? "لسا ما تسجّل أي مبلغ." : "No purchase amounts recorded."}</p>}
    </>}
  </section>;
}
