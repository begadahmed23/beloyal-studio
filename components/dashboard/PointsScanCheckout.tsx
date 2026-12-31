"use client";

import { useEffect, useRef, useState } from "react";
import PurchaseConfirmation from "./PurchaseConfirmation";
import { useCafeTheme } from "@/components/theme/CafeThemeProvider";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { fireyNashBrand } from "@/lib/business/points";
import { parseLoyaltyScan } from "@/lib/business/loyalty-scan";

import VehicleFields, {type Vehicle} from "./VehicleFields";
type CheckoutData = {
  vehicle?: Vehicle | null;
  visits?: {id:string;createdAt:string;amount:string|null;receipt:string|null;kind:string;rewardName:string|null;delta:string;actorName:string}[];
  members: { id: string; name: string; pointsBalance: string }[];
  locations: { id: string; name: string }[];
  rewards: { id: string; name: string; cost: string; locations: { locationId: string }[] }[];
  rate: string;
  refundOptions?: { id: string; amount: string; remaining: string; createdAt: string }[];
  claim?: { rewardId: string; cost: string; expiresAt: string; now: string };
};

export type PointsScanResult = { name: string; balance: string; delta: string; referralAwarded?: boolean; redeemed: boolean; refunded?: boolean };

const salonRewards = new Map([
  ["BRUSHING", "تصفيف الشعر بالسيشوار"],
  ["HAIR MASK", "ماسك شعر"],
  ["25% OFFER", "خصم ٢٥٪"],
  ["EGP1500 SERVICE", "خدمة بقيمة ١٥٠٠ جنيه"],
]);

export default function PointsScanCheckout({ value, memberId, onCancel, onComplete }: {
  value?: string;
  memberId?: string;
  onCancel: () => void;
  onComplete: (result: PointsScanResult) => void;
}) {
  const { cafe } = useCafeTheme();
  const { arabic } = useBeLoyalLanguage();
  const copy = (english: string, translated: string) => arabic ? translated : english;
  const unit = cafe.slug === fireyNashBrand.slug ? copy("flames", "لهب") : copy("points", "نقطة");
  const scan = value ? parseLoyaltyScan(value) : null;
  const [data, setData] = useState<CheckoutData | null>(null);
  const [service,setService] = useState("");
  const [dirty,setDirty] = useState(false);
  const [branch, setBranch] = useState("");
  const [claimExpired, setClaimExpired] = useState(false);
  const [recent, setRecent] = useState<{ id: string; amount: string; points: string; previousAmount?: string } | null>(null);
  const salon = (cafe.slug === "rony-el-soury" || cafe.slug === "point");
  const [choice, setChoice] = useState<CheckoutData["rewards"][number] | null>(null);
  const gift = choice?.id ?? "";
  const [mode, setMode] = useState<"purchase" | "rewards" | "refund">("purchase");
  const refund = mode === "refund";
  const pickingReward = mode === "rewards";
  const [purchaseId, setPurchaseId] = useState("");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitted = useRef<{ payload: string; id: string } | null>(null);
  const working = useRef(false);
  const token = scan?.kind === "member" ? scan.token : undefined;
  const claimCode = scan?.kind === "reward" ? scan.code : undefined;
  const legacyCode = scan?.kind === "legacy-reward";
  useEffect(() => {
    if (!token && !memberId && !claimCode) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ checkout: "1" });
    if (memberId) params.set("customer", memberId);
    if (token) params.set("search", `BL:${token}`);
    let expiry: ReturnType<typeof setTimeout> | undefined;
    fetch(`/api/loyalty/points?${params}`, {
      signal: controller.signal,
      cache: "no-store",
      headers: claimCode ? { "X-Reward-Code": claimCode } : undefined,
    })
      .then(async response => {
        const body: CheckoutData & { message?: string } = await response.json();
        if (!response.ok) throw new Error(body.message);
        if (controller.signal.aborted) return;
        if (body.claim) {
          expiry = setTimeout(() => setClaimExpired(true), Math.max(0,
            Date.parse(body.claim.expiresAt) - Date.parse(body.claim.now)));
        }
        setData(body);
      }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => { controller.abort(); clearTimeout(expiry); };
  }, [memberId, token, claimCode]);

  const member = data?.members[0];
  const currentId = member?.id;
  useEffect(() => {
    if (!currentId) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (document.hidden || pending || working.current) return;
      pending = true;
      try {
        const response = await fetch("/api/loyalty/points?checkout=1&view=rewards", {
          signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) return;
        const { rewards, rate, locations }: CheckoutData = await response.json();
        if (controller.signal.aborted || working.current) return;
        setData(previous => previous?.members[0]?.id === currentId && previous
          ? { ...previous, rewards, rate, locations } : previous);
      } catch {
        // A missed refresh is retried. The ledger also checks the confirmed price.
      } finally {
        pending = false;
      }
    }
    const interval = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [currentId]);
  const locationId = branch || data?.locations[0]?.id || "";
  const rewards = data?.rewards.filter(item =>
    item.locations.some(itemLocation => itemLocation.locationId === locationId)) ?? [];
  const rewardId = salon ? gift : data?.claim?.rewardId;
  const selected = rewards.find(item => item.id === rewardId);
  const changed = choice && (!selected || choice.cost !== selected.cost || choice.name !== selected.name);
  const redeem = Boolean(claimCode || pickingReward);
  const purchase = data?.refundOptions?.find(row => row.id === purchaseId);
  const field = "mt-1 min-h-12 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base";
  const staleCode = data?.claim && selected && data.claim.cost !== selected.cost;
  const affordable = !staleCode && !changed && selected && !!member && Number(selected.cost) <= Number(member.pointsBalance);

  async function submit(amount: string) {
    if (working.current || claimExpired || !member || !locationId || (redeem && !affordable)) return;
    if (refund && !purchase) return;
    if (refund && purchase && !review) {
      if (Number(amount) > Number(purchase.remaining)) {
        setError(copy("Amount exceeds the refundable balance.", "المبلغ أكبر من المتبقي للاسترداد."));
        return;
      }
      setError("");
      setReview(amount);
      return;
    }
    working.current = true;
    setBusy(true);
    setError("");
    const details = {
      customerId: member.id, locationId,
      ...(refund ? { kind: "REFUND", purchaseId, amount: review, reason: reason.trim() } : redeem ? { kind: "REDEMPTION", rewardId, claimCode, ...(salon && {expectedCost:String(selected?.cost),expectedBalance:String(member.pointsBalance)}) }
        : { kind: "PURCHASE", amount, ...(cafe.slug==="point" && {service:service.trim()}), ...(recent && { confirmPurchaseId: recent.id }) }),
    };
    const payload = JSON.stringify(details);
    if (submitted.current?.payload !== payload) submitted.current = { payload, id: crypto.randomUUID() };
    try {
      const response = await fetch("/api/loyalty/points", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...details, requestId: submitted.current.id }),
      });
      const result = await response.json();
      if (!redeem && response.status === 409 && result.recentPurchaseId) {
        setRecent({ id: result.recentPurchaseId, amount, points: result.points, previousAmount:result.previousAmount });
        return;
      }
      if (!response.ok) throw new Error(result.message);
      onComplete({ name: member.name, balance: result.balance, delta: result.delta, referralAwarded: result.referralAwarded, redeemed: redeem, refunded: refund });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : copy("Checkout failed.", "تعذّر إتمام العملية."));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  const localizedError = salon && arabic && error && /[a-z]/i.test(error)
    ? (/member not found/i.test(error) ? "العميل غير موجود. حدّث قائمة العملاء."
      : /balance|price changed/i.test(error) ? "الرصيد أو تكلفة المكافأة اتغيّرت. افتح الكارت تاني."
      : /insufficient/i.test(error) ? "الرصيد مش كفاية لإتمام العملية."
      : /24 hours/i.test(error) ? "الاسترداد متاح في نفس الفرع خلال ٢٤ ساعة من الدفع."
      : /membership QR/i.test(error) ? "امسح كود العضوية الموجود على الكارت."
      : "تعذّر إتمام العملية. راجع الرصيد قبل المحاولة مرة تانية.")
    : error;
  const unavailable = data && (!member ? copy("Member not found.", "العضو غير موجود.") :
    !locationId ? copy("No checkout branch is assigned.", "مفيش فرع متعيّن للكاشير.") :
    staleCode ? copy("The price changed. Ask for a fresh reward code.","السعر اتغيّر. اطلب كود مكافأة جديد.") :
    changed ? copy("This reward changed. Check the list and select again.", "المكافأة اتغيّرت. راجع القائمة واختار من جديد.") :
    redeem && !selected && !pickingReward ? copy("This reward is unavailable at this branch.", "المكافأة مش متاحة في الفرع ده.") :
    redeem && selected && !affordable ? copy("The member’s balance is too low for this reward.", "رصيد العضو مش كفاية للمكافأة.") : "");
  return (
    <PurchaseConfirmation
      key={mode}
      onCancel={onCancel} onConfirm={() => undefined} submitting={busy} error={localizedError || (legacyCode && salon && copy("Scan the membership QR instead.","امسح كود العضوية الموجود على الكارت.")) || (legacyCode && copy("Ask the customer to reopen the reward for a fresh code.", "اطلب من العميل يفتح المكافأة مرة تانية عشان يطلع كود جديد."))
        || (claimExpired && copy("The reward code expired. Ask for a fresh code.", "انتهت صلاحية الكود. اطلب من العميل كود جديد."))
        || unavailable || undefined}
      checkout={{
        title: refund ? copy("Record refund", "تسجيل استرداد") : redeem ? copy("Redeem reward", "استبدال المكافأة") : salon ? copy("Add points", "إضافة نقاط") : copy("Record purchase", "تسجيل الشراء"),
        description: member ? salon ? <span className="flex flex-wrap items-center justify-between gap-2">
          <bdi className="font-semibold text-foreground">{member.name}</bdi>
          <span>{copy("Balance", "الرصيد الحالي")} <bdi>{member.pointsBalance}</bdi> {unit}</span>
        </span> : `${member.name} · ${member.pointsBalance} ${unit}` : copy("Checking membership…", "جارٍ التحقق من العضوية…"),
        action: refund ? (review ? copy("Confirm refund", "تأكيد الاسترداد") : copy("Review refund", "مراجعة الاسترداد")) : recent ? (cafe.slug==="point" ? copy("Yes, record payment","أيوه، سجّل الدفعة") : copy("Confirm new order", "تأكيد طلب جديد")) : redeem ? copy("Confirm redemption", "تأكيد الاستبدال") : salon ? copy("Confirm points", "تأكيد إضافة النقاط") : copy("Confirm purchase", "تأكيد الشراء"),
        cancelLabel: recent && cafe.slug==="point" ? copy("No, cancel","لا، إلغاء") : undefined,
        unit, refund, requiresAmount: !redeem && !recent && !review && (!refund || !!purchase), allowed: !dirty && (cafe.slug!=="point" || redeem || refund || !!service.trim()) && (!refund || !!purchase) && !claimExpired && !!member && !!locationId && (!redeem || !!affordable),
        rate: refund ? undefined : data?.rate, onConfirm: amount => void submit(recent?.amount ?? amount),
        controls: member && <div className="mb-4 space-y-3">
          {cafe.slug==="point" && data && !recent && <>
            <VehicleFields key={member.id} id={member.id} initial={data.vehicle} arabic={arabic} onDirty={setDirty} disabled={busy}/>
            {!!data.visits?.length && <details open className="rounded-xl border p-3 text-sm">
              <summary className="cursor-pointer font-semibold">{copy("Recent activity","آخر العمليات")}</summary>
              <div className="max-h-36 overflow-y-auto">{data.visits.map(v=><div key={v.id} className="border-t py-2 wrap-anywhere">
                <bdi>{v.receipt || v.rewardName || (v.kind==="REFUND"?copy("Refund","استرداد"):v.kind)}</bdi>
                <div>{v.amount && <strong>{v.amount} EGP · </strong>}{v.delta} {unit} · {new Date(v.createdAt).toLocaleDateString(arabic?"ar-EG":"en-GB")} · {v.actorName}</div>
              </div>)}</div>
            </details>}
            {!refund && !redeem && <label className="block text-sm font-medium">{copy("Service performed","الخدمة المقدمة")}
              <input className={field} dir="auto" required maxLength={180} value={service} disabled={busy || !!recent} onChange={e=>setService(e.target.value)} placeholder={copy("e.g. Oil change","مثلاً تغيير زيت")}/>
            </label>}
          </>}
          {salon && !claimCode && !recent && !review && <div className="flex gap-1 rounded-xl bg-secondary p-1">
            {(["purchase", "rewards", "refund"] as const).map(option => {
              if (option === "refund" && !data?.refundOptions?.length) return null;
              if (option === "rewards" && !rewards.length && !pickingReward) return null;
              return <button type="button" key={option} disabled={busy} aria-pressed={mode === option}
                className="min-h-11 flex-1 rounded-lg px-1 text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                onClick={() => {
                  if (mode === option) return;
                  setMode(option); setChoice(null); setPurchaseId(""); setReason(""); setError("");
                }}>
                {option === "purchase" ? copy("Add points", "إضافة نقاط") : option === "rewards" ? copy("Rewards", "المكافآت") : copy("Refund", "استرداد")}
              </button>;
            })}
          </div>}
          {changed && <button type="button" className="min-h-11 w-full rounded-xl border" disabled={busy}
            onClick={() => { setChoice(null); setError(""); }}>{copy("Clear selection","إلغاء الاختيار")}</button>}
          {pickingReward && !rewards.length && <p>{copy("No rewards at this branch.", "مفيش مكافآت في الفرع ده.")}</p>}
          {pickingReward && rewards.length > 0 && <fieldset disabled={busy} className="min-w-0 space-y-2">
            <legend className="mb-2 font-semibold">{copy("Choose a reward", "اختار المكافأة")}</legend>
            {rewards.map(item => {
              const locked = Number(item.cost) > Number(member.pointsBalance);
              return <button type="button" key={item.id} disabled={locked} aria-pressed={!changed && gift===item.id}
                onClick={()=>{setChoice(!changed && gift===item.id ? null : item);setError("")}}
                className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-start text-sm disabled:opacity-60 ${cafe.slug === "rony-el-soury"
                  ? "border-[#c89b65] bg-[#fffcf7] text-[#522938] aria-pressed:bg-[#522938] aria-pressed:text-white"
                  : "border-border bg-card text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"}`}>
                <bdi className="min-w-0 wrap-anywhere">{arabic && cafe.slug === "rony-el-soury" ? salonRewards.get(item.name.trim().toUpperCase()) ?? item.name : item.name}</bdi>
                <span className="shrink-0 text-end"><bdi>{item.cost}</bdi> {unit}
                  <span className="block text-xs">{locked ? copy("Not enough points","النقاط غير كافية") : !changed && gift===item.id ? copy("Selected","تم الاختيار") : copy("Select","اختيار")}</span>
                </span>
              </button>
            })}
            {selected && !changed && <p role="status" className="text-sm">{copy("Balance after redemption","الرصيد بعد الاستبدال")} · {Number((Number(member.pointsBalance)-Number(selected.cost)).toFixed(6))} {unit}</p>}
          </fieldset>}
          {!salon && data?.refundOptions && !redeem && !recent && !review && (
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-border p-1">
              {[false,true].map(mode => <button key={String(mode)} type="button" aria-pressed={refund === mode}
                className={`min-h-11 rounded-lg text-sm font-semibold ${mode === refund ? "bg-primary text-primary-foreground" : ""}`}
                disabled={busy} onClick={() => { setMode(mode ? "refund" : "purchase"); setError(""); }}>
                {mode ? copy("Refund","استرداد") : copy("Purchase","شراء")}
              </button>)}
            </div>)}
          {refund && data && <>
            <p className="text-sm text-muted-foreground">{data.locations[0]?.name} · {copy("Last 24 hours","آخر ٢٤ ساعة")}</p>
            {review && purchase ? <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
              <strong>{copy("Refund","استرداد")} {review} {copy("EGP","جنيه")}</strong>
              <p>{copy("Original purchase","الشراء الأصلي")} · {purchase.amount} {copy("EGP","جنيه")} · {new Date(purchase.createdAt).toLocaleString(arabic ? "ar-EG":"en-EG", {timeZone:cafe.timezone})}</p>
              {reason.trim() && <p dir="auto" className="wrap-anywhere">{reason}</p>}
              <p>{copy("This reverses loyalty credit. Return the money separately.", "هيتم خصم النقاط. رجّع الفلوس للعميل بشكل منفصل.")}</p>
              <button type="button" className="min-h-11 font-semibold underline" disabled={busy} onClick={() => { setReview(""); setError(""); }}>{copy("Edit","تعديل")}</button>
            </div> : !data.refundOptions?.length ? <p>{copy("No refundable purchases at this branch.", "مفيش مشتريات متاحة للاسترداد في الفرع ده.")}</p> : <>
              <label className="block text-sm">{copy("Original purchase","الشراء الأصلي")}
                <select value={purchaseId} required disabled={busy} className={field} onChange={e => { setPurchaseId(e.target.value); setError(""); }}>
                  <option value="">{copy("Choose purchase","اختار عملية الشراء")}</option>
                  {data.refundOptions.map(row => <option key={row.id} value={row.id}>{row.amount} {copy("EGP","جنيه")} · {new Date(row.createdAt).toLocaleString(arabic ? "ar-EG":"en-EG",{timeZone:cafe.timezone,month:"short",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit"})}</option>)}
                </select>
              </label>
              {purchase && <p className="text-sm font-medium">{copy("Refundable","المتاح للاسترداد")} · {purchase.remaining} {copy("EGP","جنيه")}</p>}
              <label className="block text-sm">{copy("Reason (optional)","السبب (اختياري)")}
                <input dir="auto" disabled={busy} className={field} maxLength={240} value={reason} onChange={e => setReason(e.target.value)}/>
              </label>
            </>}
          </>}
          {data && data.locations.length > 1 && <label className="block text-sm">{copy("Branch", "الفرع")}
            <select className="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base" value={locationId} onChange={event => setBranch(event.target.value)} disabled={busy || !!recent}>
              {data.locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
          {claimCode && selected && <p className="wrap-anywhere rounded-xl border border-border px-3 py-2 font-semibold">{selected.name} · {selected.cost} {unit}</p>}
          {recent && <p role="alert" className="rounded-xl border border-amber-500/60 bg-amber-500/10 p-3 text-sm font-medium">
            {cafe.slug==="point" ? copy(
              `A similar payment of ${recent.previousAmount ?? recent.amount} EGP was recorded in the last 24 hours. Is ${recent.amount} EGP for ${service.trim()} a separate payment?`,
              `اتسجلت دفعة مشابهة بقيمة ${recent.previousAmount ?? recent.amount} جنيه خلال آخر ٢٤ ساعة. هل مبلغ ${recent.amount} جنيه مقابل ${service.trim()} دفعة جديدة؟`
            ) : copy(
              `This customer already received ${recent.points} ${unit} for a ${recent.amount} EGP purchase here in the last two minutes. Is this a new order?`,
              `العميل أخد ${recent.points} ${unit} على طلب بـ ${recent.amount} جنيه في نفس الفرع خلال آخر دقيقتين. ده طلب جديد؟`,
            )}
          </p>}
        </div>,
      }}
    />
  );
}
