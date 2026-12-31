"use client";
import { ConfirmAction } from "@/components/ui/ActionPopup";

import { AnalyticsSkeleton } from "@/components/dashboard/DashboardSkeletons";
import { SkeletonGroup, SkeletonRows } from "@/components/ui/skeleton";
import { useEffect, useRef, useState, type ComponentProps, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown, Download, Gift, ScanLine, QrCode } from "lucide-react";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { useCafeTheme } from "@/components/theme/CafeThemeProvider";
import { fireyNashBrand, normalizePointsInput } from "@/lib/business/points";
import PointsAnalytics from "./PointsAnalytics";
import StoreJoinQRCodes from "./StoreJoinQRCodes";

type Location = { id: string; name: string };
type Reward = {
  id: string; name: string; description: string | null; conditions: string | null; cost: string;
  archivedAt: string | null; enabled: boolean; expiresAt: string | null; photoUrl: string | null; locations: { locationId: string }[];
};
type ActivityKind = "PURCHASE" | "REDEMPTION" | "REFUND" | "REFERRAL";
type Data = {
  loadedAt?: number; rate: string; locations: Location[]; rewards: Reward[];
  history: { id: string; kind: ActivityKind; amount: string | null; delta: string; createdAt: string; receipt: string | null;
    rewardName: string | null; actorName: string; location: { name: string }; customer: { name: string } | null }[];
  totals: { kind: ActivityKind; _count: { _all: number }; _sum: { amount: string | null; delta: string | null } }[];
  analytics?: ComponentProps<typeof PointsAnalytics>["analytics"];
  breakdown?: ComponentProps<typeof PointsAnalytics>["breakdown"];
};

const endpoint = "/api/loyalty/points";
const panel = "min-w-0 space-y-4 rounded-[24px] border border-border bg-card p-4 shadow-sm sm:p-6";
const control = "min-h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 py-2 text-base text-foreground focus-visible:outline-2 focus-visible:outline-ring";
const buttonBase = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50";
const button = `${buttonBase} hover:bg-secondary`;
const primary = `${buttonBase} bg-primary text-primary-foreground hover:bg-primary/90`;
const empty: Data = { rate: "10", locations: [], rewards: [], history: [], totals: [] };

async function readPoints(view: "rewards" | "overview"): Promise<Data> {
  const response = await fetch(`${endpoint}?view=${view}`, { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || "Unable to load points loyalty.");
  return { ...body, loadedAt: Date.now() };
}

async function sendPoints(data: FormData | object) {
  const response = await fetch(endpoint, {
    method: "POST", ...(data instanceof FormData ? { body: data } : {
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || "Unable to save.");
  return body;
}

export default function PointsDashboard({ view, birthdays }: { view: "rewards" | "overview"; birthdays?: React.ReactNode }) {
  const { cafe, userRole } = useCafeTheme();
  const { lang, dir, arabic } = useBeLoyalLanguage();
  const copy = (en: string, ar: string) => arabic ? ar : en;
  const [data, setData] = useState(empty);
  const [limit, setLimit] = useState(5);
  const [loading, setLoading] = useState(true);
  const [rateDraft, setRateDraft] = useState<string | null>(null);
  const [reward, setReward] = useState<Reward | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const saving = useRef(false);
  const editorTitle = useRef<HTMLHeadingElement>(null);
  const addReward = useRef<HTMLButtonElement>(null);
  const rewardTrigger = useRef<HTMLButtonElement | null>(null);
  const admin = userRole === "CAFE_ADMIN";

  useEffect(() => {
    if (cafe.loyaltyMode !== "POINTS" || !admin) return;
    let mounted = true;
    readPoints(view).then(value => { if (mounted) setData(value); })
      .catch(reason => { if (mounted) setError(reason.message); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [view, cafe.loyaltyMode, admin]);

  useEffect(() => {
    if (!reward || !editorTitle.current) return;
    editorTitle.current.focus({ preventScroll: true });
    editorTitle.current.scrollIntoView({ block: "start" });
  }, [reward]);

  function openReward(value: Reward | "new", trigger: HTMLButtonElement) {
    setError("");
    setMessage("");
    rewardTrigger.current = trigger;
    setReward(value);
  }

  function closeReward() {
    setReward(null);
    window.requestAnimationFrame(() => {
      const target = rewardTrigger.current?.isConnected ? rewardTrigger.current : addReward.current;
      target?.focus({ preventScroll: true });
    });
  }

  async function save(write: () => Promise<unknown>, done?: () => void) {
    if (saving.current) return;
    saving.current = true;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await write();
      setMessage(copy("Saved.", "تم الحفظ."));
      done?.();
      try { setData(await readPoints(view)); }
      catch { setError(copy("Saved. Refresh to see the latest details.", "تم الحفظ. حدّث الصفحة لعرض آخر البيانات.")); }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy("Unable to save.", "تعذّر الحفظ."));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const editing = reward && reward !== "new" ? reward : null;

  function deleteButton(item: Reward) {
    return <ConfirmAction
      title={copy(`Delete “${item.name}”?`, `حذف «${item.name}»؟`)}
      description={copy("This removes the reward from all branches, customer cards and checkout. You can’t restore it. Past redemptions and points stay unchanged.",
        "المكافأة هتتحذف من كل الفروع وكروت العملاء والكاشير ومش هتقدر ترجعها. النقاط وعمليات الاستبدال السابقة مش هتتغيّر.")}
      cancelLabel={copy("Cancel", "إلغاء")} confirmLabel={copy("Delete", "حذف")}
      onConfirm={() => void save(() => sendPoints({ action: "delete", id: item.id, archivedAt: item.archivedAt }), reward ? closeReward : undefined)}>
      <button type="button" disabled={busy} className={`${button} border-destructive/40 text-destructive`}>
        {copy("Delete reward", "حذف المكافأة")}
      </button>
    </ConfirmAction>;
  }

  function saveReward(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!form.has("locationId")) {
      setError(copy("Select at least one branch.", "اختار فرع واحد على الأقل."));
      editorTitle.current?.scrollIntoView({ block: "start" });
      return;
    }
    void save(async () => {
      const file = form.get("photo");
      let photoUrl = form.has("removePhoto") ? null : editing?.photoUrl ?? null;
      if (file instanceof File && file.size) {
        const upload = new FormData();
        upload.set("photo", file);
        photoUrl = (await sendPoints(upload)).photoUrl;
      }
      const expiry = String(form.get("expiresAt") || "");
      return sendPoints({
        action: "reward", ...(editing && { id: editing.id, restoreFrom: editing.archivedAt }),
        name: form.get("name"), description: form.get("description"), conditions: form.get("conditions"),
        cost: normalizePointsInput(String(form.get("cost") ?? "")), enabled: form.has("enabled"), locationIds: form.getAll("locationId"), photoUrl,
        expiresAt: expiry ? new Date(expiry).toISOString() : null,
      });
    }, closeReward);
  }

  if (cafe.loyaltyMode !== "POINTS" || !admin) return null;

  const buy = data.totals.find(row => row.kind === "PURCHASE");
  const redeem = data.totals.find(row => row.kind === "REDEMPTION");
  const refund = data.totals.find(row => row.kind === "REFUND");
  const salon = (cafe.slug === "rony-el-soury" || cafe.slug === "point");
  const firey = cafe.slug === fireyNashBrand.slug;
  const unit = firey ? copy("Flames", "لهب") : copy("Points", "نقاط");
  const locale = arabic ? "ar-EG" : "en-EG";
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "EGP" });
  const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: cafe.timezone });

  return (
    <div id={view === "rewards" ? "loyalty-program" : undefined} lang={lang} dir={dir} className="min-w-0 scroll-mt-24 space-y-4">
      {error && !reward && <p role="alert" className="rounded-xl border border-destructive/50 p-3">{error}</p>}
      {message && <p role="status" className="text-sm text-primary">{message}</p>}
      {view === "overview" ? <>
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm text-muted-foreground">{cafe.name}</p>
            <h1 className="text-3xl font-semibold tracking-tight">{copy("Overview", "نظرة عامة")}</h1></div>
          <div className="flex flex-wrap gap-2">
            <Link className={primary} href="/dashboard/settings#loyalty-program"><Gift size={16} aria-hidden="true" />{copy("Manage rewards", "إدارة المكافآت")}</Link>
            <Link className={button} href="/dashboard/scanner/phone"><ScanLine size={16} aria-hidden="true" />{copy("Scan a card", "امسح الكارت")}</Link>
          </div>
        </header>
        {birthdays}
        {loading && <AnalyticsSkeleton points label={copy("Loading analytics…", "جارٍ تحميل التحليلات…")} />}
        {data.analytics && data.breakdown && <PointsAnalytics analytics={data.analytics} breakdown={data.breakdown}
          purchaseCount={buy?._count._all ?? 0} netSpending={Number(buy?._sum.amount ?? 0) - Number(refund?._sum.amount ?? 0)}
          issued={Number(buy?._sum.delta ?? 0)} redeemed={Math.abs(Number(redeem?._sum.delta ?? 0))}
          rewards={redeem?._count._all ?? 0} unit={unit} />}
        <details className="group min-w-0 rounded-2xl border border-border bg-card px-4 sm:px-6" onToggle={e => { if (!e.currentTarget.open) setLimit(5); }}>
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 font-semibold">
            {copy("Recent activity", "آخر النشاط")}
            <span className="flex items-center gap-1 text-sm text-primary">
              <span className="group-open:hidden">{copy("Show","عرض")}</span><span className="hidden group-open:inline">{copy("Hide","إخفاء")}</span>
              <ChevronDown size={16} className="group-open:rotate-180"/>
            </span>
          </summary>
          <div className="flex justify-end">
            <a className={button} href={endpoint + "/export?view=ledger"}><Download size={15} aria-hidden="true" />{copy("Activity CSV", "تحميل سجل النشاط")}</a>
          </div>
          {loading && <SkeletonGroup label={copy("Loading activity…", "جارٍ تحميل النشاط…")}><SkeletonRows /></SkeletonGroup>}
          {!loading && !data.history.length && <p className="text-sm text-muted-foreground">{copy("No transactions recorded yet.", "مفيش معاملات مسجلة لسه.")}</p>}
          <ul className="divide-y divide-border">{data.history.slice(0, limit).map(row => <li key={row.id} className="min-w-0 py-3 text-sm">
            <div className="flex flex-wrap justify-between gap-1"><p className="min-w-0 wrap-anywhere font-semibold">{row.customer?.name ?? copy("Deleted customer", "عميل محذوف")}</p>
              <p className="wrap-anywhere font-medium tabular-nums"><bdi>{row.amount ? money.format(Number(row.amount)) : `${row.delta} ${unit}`}</bdi></p></div>
            <p className="mt-1 wrap-anywhere text-xs text-muted-foreground">{row.rewardName ?? (row.kind === "REFERRAL" ? copy("Referral bonus", "مكافأة دعوة صديقة") : row.kind === "PURCHASE" ? copy("Purchase", "شراء") : row.kind === "REFUND" ? copy("Refund", "استرداد") : copy("Reward", "مكافأة"))} · {row.location.name} · {row.actorName} · {time.format(new Date(row.createdAt))}{row.receipt && ` · ${row.receipt}`}</p>
          </li>)}</ul>
          {limit < data.history.length && <button className={button + " mb-4 w-full"} onClick={() => setLimit(n => n+10)}>{copy("Show more transactions","عرض المزيد")}</button>}
        </details>
        <details className="group rounded-2xl border border-border bg-card px-4 sm:px-6">
          <summary className="flex min-h-16 cursor-pointer list-none items-center gap-2 font-semibold"><QrCode size={18}/>{copy("Branch QR codes","أكواد الفروع")}<ChevronDown className="ms-auto group-open:rotate-180" size={18}/></summary>
          <div className="pb-4"><StoreJoinQRCodes /></div>
        </details>
      </> : <section className={panel}>
        {!reward && <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Gift size={19} className="text-primary" aria-hidden="true" />{copy("Rewards", "المكافآت")}</h2>
          <button ref={addReward} type="button" className={primary} disabled={loading || busy || !!reward}
            onClick={event => openReward("new", event.currentTarget)}>{copy("Add reward", "أضف مكافأة")}</button>
        </div>}
        {reward && <section aria-labelledby="reward-editor" className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 id="reward-editor" ref={editorTitle} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold outline-none">{editing ? copy("Edit reward", "عدّل المكافأة") : copy("Add reward", "أضف مكافأة")}</h3>
            <button className={button} type="button" disabled={busy} onClick={closeReward}>{copy("Cancel", "إلغاء")}</button>
          </div>
          {error && <p role="alert" className="rounded-xl border border-destructive/50 p-3">{error}</p>}
          <form key={editing?.id ?? "new"} className="grid min-w-0 gap-4 [&_input[type=checkbox]]:size-5 [&_input[type=checkbox]]:accent-primary" aria-busy={busy} onSubmit={saveReward}>
            <fieldset disabled={busy} className="grid min-w-0 gap-4">
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1 text-sm">{copy("Item name", "اسم العنصر")}<input className={control} name="name" defaultValue={editing?.name} maxLength={100} required /></label>
              <label className="grid min-w-0 gap-1 text-sm">{copy(firey ? "Flames needed to redeem" : "Points needed to redeem", firey ? "اللهب المطلوب للاستبدال" : "النقاط المطلوبة للاستبدال")}<input className={control} name="cost" defaultValue={editing?.cost} inputMode="decimal" required /></label>
              </div>
              {!salon && <>
              {editing?.photoUrl && <Image src={editing.photoUrl} alt={editing.name} unoptimized width={120} height={90} className="h-24 w-32 rounded-xl object-contain"/>}
              <label className="grid min-w-0 gap-1 text-sm">{copy("Upload reward photo", "ارفع صورة المكافأة")}<input className={`${control} file:me-2 file:max-w-full file:text-sm`} name="photo" type="file" accept="image/png,image/jpeg,image/webp" /></label>
              {editing?.photoUrl && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="removePhoto" /> {copy("Remove photo", "احذف الصورة")}</label>}
              </>}
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1 text-sm">{copy("Description", "الوصف")}<textarea className={`${control} min-h-24 resize-y`} name="description" defaultValue={editing?.description ?? ""} maxLength={600} /></label>
              <label className="grid min-w-0 gap-1 text-sm">{copy("Conditions", "الشروط")}<textarea className={`${control} min-h-24 resize-y`} name="conditions" defaultValue={editing?.conditions ?? ""} maxLength={1000} /></label>
              </div>
              <h4 className="border-t border-border pt-4 font-semibold">{copy("Availability","الإتاحة")}</h4>
              <label className="grid min-w-0 gap-1 text-sm">{copy("Expiration (optional)", "تاريخ الانتهاء (اختياري)")}<input className={control} name="expiresAt" type="datetime-local" defaultValue={editing?.expiresAt ? new Date(Date.parse(editing.expiresAt) - new Date(editing.expiresAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : undefined} /></label>
              <fieldset className="grid min-w-0 gap-1"><legend className="text-sm">{copy("Participating branches", "الفروع المشاركة")}</legend>
                {data.locations.map(item => <label className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-card px-3 text-sm" key={item.id}><input type="checkbox" name="locationId"
                  value={item.id} defaultChecked={editing ? editing.locations.some(selected => selected.locationId === item.id) : true} /> {item.name}</label>)}
              </fieldset>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={editing?.archivedAt ? true : editing?.enabled ?? true} /> {copy("Show on customer cards", "عرض المكافأة على كروت العملاء")}</label>
            </fieldset>
            <div className="grid gap-2 sm:flex sm:flex-wrap">
              <button className={primary} disabled={busy}>{busy ? copy("Saving…", "جارٍ الحفظ…") : editing?.archivedAt ? copy("Restore reward","استعادة المكافأة") : copy("Save reward", "احفظ المكافأة")}</button>
              {editing && !editing.archivedAt && <ConfirmAction
                title={copy(`Archive “${editing.name}”?`, `أرشفة «${editing.name}»؟`)}
                description={copy("Customers will see this reward as unavailable. Staff won’t be able to redeem it.", "المكافأة هتظهر للعملاء كغير متاحة ومش هيقدر الكاشير يستبدلها.")}
                cancelLabel={copy("Cancel","إلغاء")} confirmLabel={copy("Archive","أرشفة")}
                onConfirm={() => void save(() => sendPoints({ action: "archive", id: editing.id }), closeReward)}>
                <button type="button" className={button} disabled={busy}>{copy("Archive reward", "أرشف المكافأة")}</button>
              </ConfirmAction>}
              {editing && deleteButton(editing)}
            </div>
          </form>
        </section>}
        <div hidden={!!reward} className="space-y-4">
        <details className="group rounded-2xl border border-border bg-secondary/25">
          <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
            <span><span className="block text-muted-foreground">{copy("Earning rate","معدل الكسب")}</span>
              <strong>{loading ? "…" : copy(`100 EGP earns ${data.rate} ${unit}`,`كل ١٠٠ جنيه = ${data.rate} ${unit}`)}</strong></span>
            <span className="flex items-center gap-1 font-semibold text-primary">{copy("Edit rate","تعديل المعدل")}<ChevronDown size={16} className="group-open:rotate-180"/></span>
          </summary>
        <form className="grid min-w-0 items-end gap-2 rounded-2xl border border-border bg-secondary/35 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-4" onSubmit={event => {
          event.preventDefault();
          void save(() => sendPoints({ action: "rate", rate: normalizePointsInput(rateDraft ?? data.rate) }), () => setRateDraft(null));
        }}>
          <label className="grid min-w-0 gap-1 text-sm">{copy(`${unit} per 100 EGP`, `${unit} لكل ١٠٠ ج.م`)}
            <input className={control} inputMode="decimal" value={rateDraft ?? data.rate} onChange={event => setRateDraft(event.target.value)} required />
          </label>
          <button className={button} disabled={busy || loading || !!reward}>{copy("Save rate", "احفظ المعدل")}</button>
        </form>
        </details>
        <div className="grid min-w-0 gap-3 lg:grid-cols-2">
          {loading && <SkeletonGroup label={copy("Loading rewards…", "جارٍ تحميل المكافآت…")}><SkeletonRows /></SkeletonGroup>}
          {!loading && !data.rewards.length && !reward && <p className="py-3 text-sm text-muted-foreground">{cafe.slug === "point" ? copy("Name a reward and set its points cost.", "اكتب اسم المكافأة وحدد عدد النقاط.") : salon ? copy("Add a salon reward and its points cost.","أضيفي مكافأة وحددي عدد النقاط.") : copy("Add your first item with a photo and a redemption cost.", "أضف أول عنصر مع صورته وتكلفة استبداله.")}</p>}
          {data.rewards.map(item => {
            const expired = !!item.expiresAt && Date.parse(item.expiresAt) <= (data.loadedAt ?? 0);
            const branches = data.locations.filter(branch => item.locations.some(link => link.locationId === branch.id));
            const active = !item.archivedAt && item.enabled && !expired && branches.length > 0;
            return <article key={item.id} className="min-w-0 rounded-2xl border border-border p-3 sm:p-4">
              <div className="flex items-center gap-3">
                {!salon && item.photoUrl ? <Image src={item.photoUrl} alt="" unoptimized width={96} height={96} className="size-16 shrink-0 rounded-xl bg-secondary object-contain sm:size-20"/> :
                  <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Gift/></div>}
                <div className="min-w-0"><h3 className="wrap-anywhere font-semibold">{item.name}</h3>
                  <p className="text-sm font-semibold text-primary">{item.cost} {unit}</p>
                  <p className="mt-1 wrap-anywhere text-xs text-muted-foreground">{branches.map(b=>b.name).join(" · ") || copy("No branches","بدون فروع")}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <span className="flex items-center gap-2 text-sm"><span className={`size-2 rounded-full ${active ? "bg-emerald-500" : "bg-zinc-400"}`}/>{item.archivedAt ? copy("Unavailable","غير متاحة") : expired ? copy("Expired","منتهية") : active ? copy("Available","متاحة") : copy("Hidden","مخفية")}</span>
                {deleteButton(item)}
                <button type="button" className={button} disabled={busy} onClick={event => openReward(item, event.currentTarget)}>{item.archivedAt ? copy("Edit & restore","تعديل واستعادة") : copy("Edit reward","تعديل المكافأة")}</button>
              </div>
            </article>;
          })}
        </div>
        </div>
      </section>}
    </div>
  );
}
