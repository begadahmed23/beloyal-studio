"use client";

import { CakeSlice, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";

export type BirthdayRow = { memberNumber: string; name: string; days: number; date: string };

export default function SalonBirthdays({ rows }: { rows: BirthdayRow[] }) {
  const { arabic } = useBeLoyalLanguage();
  const [selected, setSelected] = useState<string[]>([]);
  const [limit, setLimit] = useState(4);
  const copy = (en: string, ar: string) => arabic ? ar : en;
  const format = new Intl.DateTimeFormat(arabic ? "ar-EG" : "en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  return <section translate="no" className="min-w-0 rounded-3xl border border-border bg-card px-4 py-4 sm:px-6">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <CakeSlice size={20} className="text-primary" aria-hidden="true"/>
        {copy("Upcoming birthdays", "أعياد الميلاد القريبة")}
      </h2>
      <span className="text-sm text-muted-foreground">{copy("Today and the next 2 days", "النهارده واليومين الجايين")}</span>
    </header>
    {!rows.length && <p className="mt-3 text-sm text-muted-foreground">{copy("No birthdays in this period.", "مفيش أعياد ميلاد في الفترة دي.")}</p>}
    <ul className="mt-1 divide-y divide-border">
      {rows.slice(0,limit).map(row => <li key={row.memberNumber} className="flex items-center">
        <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
          <input type="checkbox" className="size-5 accent-primary" aria-label={copy("Message ", "إرسال رسالة إلى ") + row.name}
            checked={selected.includes(row.memberNumber)} disabled={selected.length >= 50 && !selected.includes(row.memberNumber)}
            onChange={() => setSelected(old => old.includes(row.memberNumber) ? old.filter(n => n !== row.memberNumber) : [...old, row.memberNumber])}/>
        </label>
        <Link prefetch={false} href={`/dashboard/members?member=${encodeURIComponent(row.memberNumber)}`}
          className="flex min-w-0 flex-1 min-h-14 items-center gap-3 rounded-lg py-2 text-sm hover:bg-secondary">
          <span className="min-w-0 flex-1"><span className="block wrap-anywhere font-semibold"><bdi>{row.name}</bdi></span>
            <bdi dir="ltr" className="text-xs text-muted-foreground">{row.memberNumber}</bdi></span>
          <span className="text-end font-medium">
            {row.days < 2 && <strong className="block text-primary">{row.days === 0 ? copy("Today", "النهارده") : copy("Tomorrow", "بكرة")}</strong>}
            {format.format(new Date(row.date))}
          </span>
          <ChevronRight size={16} className="shrink-0 rtl:rotate-180" aria-hidden="true"/>
        </Link>
      </li>)}
    </ul>
    {rows.length > 4 && <button type="button" className="min-h-11 w-full text-sm font-semibold text-primary"
      onClick={() => setLimit(limit >= rows.length ? 4 : limit + 10)}>
      {limit >= rows.length ? copy("Show less", "عرض أقل") : copy("Show more", "عرض المزيد")}
    </button>}
    {!!selected.length && <Link prefetch={false} href={"/dashboard/campaigns?birthday=" + encodeURIComponent(selected.join(","))}
      className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground">
      {copy("Write a birthday message", "كتابة رسالة عيد ميلاد")} ({selected.length}/50)
    </Link>}
  </section>;
}
