"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";

type Row = {
  id: string; name: string; customer: { name: string; phone: string | null; memberNumber: string };
  recordedAt: string; resolvedAt?: string; resolution: string | null; hasNext: boolean;
};

export default function MissingMedicationList({ rows, showResolved, page, timezone, showStaffPass, overview = false }: {
  rows: Row[]; showResolved: boolean; page: number; timezone: string; showStaffPass: boolean; overview?: boolean;
}) {
  const router = useRouter();
  const { arabic } = useBeLoyalLanguage();
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState("");
  const date = new Intl.DateTimeFormat(arabic ? "ar-EG" : "en-EG", { dateStyle: "medium", timeStyle: "short", timeZone: timezone });
  const url = `/dashboard/missing-medications?status=${showResolved ? "resolved" : "open"}`;
  const visible = rows;

  async function markSupplied(id: string) {
    setPending(id);
    setError("");
    try {
      const response = await fetch("/api/pharmacy/missing", { method: "PATCH",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      if (!response.ok) throw new Error((await response.json()).message);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The medication could not be marked as supplied.");
    } finally { setPending(undefined); }
  }

  return <section className={overview ? "space-y-4 rounded-[24px] border border-border bg-card p-4 sm:p-6" : "mx-auto max-w-5xl space-y-5"}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <h1 className="text-2xl font-semibold">{arabic ? "الأدوية غير المتوفرة" : "Missing Medications"}</h1>
      {overview && <Link href="/dashboard/missing-medications" prefetch={false} className="text-sm font-semibold text-primary underline">
        {arabic ? "عرض الكل والسجل" : "View all and history"}
      </Link>}
      {showStaffPass && <a href="/api/pharmacy/staff-pass" className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-primary">
        {arabic ? "تحميل بطاقة الإدارة لـ Apple Wallet" : "Add administrator pass to Apple Wallet"}
      </a>}
    </div>
    {!overview && <nav className="flex gap-2" aria-label={arabic ? "حالة الصرف" : "Medication status"}>
      {[false, true].map(resolved => <Link key={String(resolved)} href={`?status=${resolved ? "resolved" : "open"}`} prefetch={false}
        aria-current={resolved === showResolved ? "page" : undefined}
        className={`rounded-lg px-4 py-2 text-sm font-medium ${resolved === showResolved ? "bg-primary text-primary-foreground" : "bg-card text-foreground"}`}>
        {resolved ? (arabic ? "تمت المعالجة" : "Resolved") : (arabic ? "قيد المتابعة" : "Unresolved")}
      </Link>)}
    </nav>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!visible.length && <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">{arabic ? "لا توجد أدوية بهذه الحالة." : "No medications with this status."}</p>}
    <p className="text-sm text-muted-foreground" role="status">{arabic ? `عدد الأدوية المعروضة: ${visible.length}` : `${visible.length} medication records shown`}</p>
    <ul className="grid min-w-0 grid-cols-1 gap-3">
      {visible.map(row => <li key={row.id} className="grid min-w-0 items-center gap-3 rounded-2xl border border-border bg-card p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <div className="min-w-0 wrap-break-word">
          <div className="font-semibold"><bdi>{row.name}</bdi></div>
          <div className="text-xs text-muted-foreground">{row.resolution === "SUPPLIED" ? (arabic ? "تم الصرف" : "Supplied") :
            row.resolution === "REMOVED" ? (arabic ? "تمت الإزالة من القائمة" : "Removed from checklist") : (arabic ? "غير متوفر" : "Missing")}</div>
        </div>
        <div className="min-w-0 wrap-break-word text-sm">
          <bdi>{row.customer.name}</bdi>
          <p className="text-xs text-muted-foreground"><bdi>{row.customer.phone ?? row.customer.memberNumber}</bdi></p>
        </div>
        <div className="text-xs text-muted-foreground">
          <p className="font-medium">{arabic ? "تاريخ تسجيل النقص" : "Marked missing"}</p>
          <time dateTime={row.recordedAt}>{date.format(new Date(row.recordedAt))}</time>
          {row.resolvedAt && <p>{arabic ? "تمت المعالجة " : "Resolved "}<time dateTime={row.resolvedAt}>{date.format(new Date(row.resolvedAt))}</time></p>}
        </div>
        {!row.resolvedAt && <button type="button" disabled={Boolean(pending)} onClick={() => void markSupplied(row.id)}
          className="min-h-10 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          {pending === row.id ? (arabic ? "جارٍ الحفظ…" : "Saving…") : (arabic ? "تسجيل الصرف" : "Mark supplied")}
        </button>}
      </li>)}
    </ul>
    {!overview && <div className="flex gap-4 text-sm">
      {page > 1 && <Link prefetch={false} href={`${url}&page=${page - 1}`}>{arabic ? "السابق" : "Previous"}</Link>}
      {rows[0]?.hasNext && <Link prefetch={false} href={`${url}&page=${page + 1}`}>{arabic ? "التالي" : "Next"}</Link>}
    </div>}
  </section>;
}
