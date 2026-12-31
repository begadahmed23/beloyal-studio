"use client";
import { useEffect, useRef, useState } from "react";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { ActionButton } from "@/components/ui/action-button";
import { Bell, Loader2, LockKeyhole, Save } from "lucide-react";
import { pointsChangeMessage, configuredWalletLocations, walletNotificationPreview, DEFAULT_PHARMACY_MESSAGES, type WalletLocation, type WalletNotificationSettings } from "@/lib/wallet/notification-text";

type Data = { canEditPin?: boolean; points?: boolean; firey?: boolean; settings: WalletNotificationSettings; rewardName: string; target: number; pharmacyGoogleNoticesEnabled?: boolean };
export default function WalletNotificationSettings({ carService=false, salon=false, cafeId, section, manageLocation = false, editNearbyMessages = false, pointsMode = false, pharmacyMode = false }: {
  carService?: boolean;
  salon?: boolean;
  cafeId: string;
  section?: string;
  manageLocation?: boolean;
  editNearbyMessages?: boolean;
  pointsMode?: boolean;
  pharmacyMode?: boolean;
}) {
  const { t, arabic, jordan } = useBeLoyalLanguage();
  const [pinDrafts, setPinDrafts] = useState<Record<number,string>>({});
  const [nearbyDrafts, setNearbyDrafts] = useState<Record<number, string>>({});
  const [data, setData] = useState<Data | null>(null);
  const points = pointsMode || data?.points;
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/wallet/notifications?cafeId=${encodeURIComponent(cafeId)}`, { cache: "no-store", signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.message); return body as Data; })
      .then(body => { if (!controller.signal.aborted) setData(body); })
      .catch(reason => { if (reason.name !== "AbortError") setError(reason.message); });
    return () => controller.abort();
  }, [cafeId]);
  async function save() {
    if (!data || savingRef.current) return;
    savingRef.current = true;
    setSaving(true); setError(""); setStatus("");
    try {
      const response = await fetch("/api/wallet/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cafeId, ...(manageLocation ? data.settings : { pointsMessages: data.settings.pointsMessages, stampSuffix: data.settings.stampSuffix, rewardSuffix: data.settings.rewardSuffix, resetSuffix: data.settings.resetSuffix, ...(pharmacyMode && { pharmacyMissingMessage: data.settings.pharmacyMissingMessage, pharmacyStaffReminder: data.settings.pharmacyStaffReminder }) }) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      setData(body); setStatus("Saved. Wallet will use the new wording the next time it updates a card.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save."); }
    finally { savingRef.current = false; setSaving(false); }
  }
  function edit(key: keyof WalletNotificationSettings, value: string | number | boolean | null) {
    setData(previous => previous ? { ...previous, settings: { ...previous.settings, [key]: value } } : previous);
    setStatus("");
  }
  const locations = configuredWalletLocations(data?.settings);
  const nearbyEdits = locations.flatMap((location, index) => {
    const message = (nearbyDrafts[index] ?? location.message).trim();
    const mapsUrl = data?.canEditPin ? pinDrafts[index]?.trim() : undefined;
    const changed = mapsUrl !== undefined && mapsUrl !== (location.mapsUrl ?? "");
    if (!changed && message === location.message.trim()) return [];
    return [{ index, name: location.name, latitude: location.latitude, longitude: location.longitude,
      ...(changed ? {mapsUrl,previousUrl:location.mapsUrl ?? ""} : {}), previousMessage: location.message, message }];
  });

  async function saveNearbyMessages() {
    if (!data || savingRef.current || !nearbyEdits.length || nearbyEdits.some(edit => !edit.message || edit.mapsUrl === "")) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const response = await fetch("/api/wallet/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cafeId, edits: nearbyEdits }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      setData(previous => previous && {
        ...previous,
        settings: {
          ...previous.settings,
          nearbyLocations: body.settings.nearbyLocations,
          nearbyMessage: body.settings.nearbyMessage,
        },
      });
      setNearbyDrafts({});
      setPinDrafts({});
      setStatus(t("Nearby messages saved. Existing passes will refresh automatically."));
    } catch (reason) {
      setError(reason instanceof Error ? t(reason.message) : t("Could not save."));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  function setLocations(value: WalletLocation[]) {
    setData(previous => previous ? {...previous,settings:{...previous.settings,nearbyLocations:value}} : previous);
    setStatus("");
  }
  return <section className="mt-5 rounded-3xl border border-[var(--wallet-border,#e4e4e7)] bg-[var(--wallet-surface,#ffffff)] p-4 text-[var(--wallet-text,#18181b)] sm:p-6" >
    {section !== "nearby" && <>
    <h2 className="flex items-center gap-2 text-lg font-semibold"><Bell size={19}/> {pharmacyMode ? (arabic ? "تنبيهات الأدوية الناقصة" : "Missing medication alerts") : points ? (arabic ? "الرسائل التلقائية" : "Automatic messages") : "Wallet notifications"}</h2>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--wallet-muted,#71717a)]">{pharmacyMode ? (arabic ? "عدّل نص التنبيهات التلقائية. الحفظ لا يرسل رسالة الآن." : "Edit the automatic messages below. Saving won’t send a notification now.") : points ? (arabic ? "هنضيف الرصيد تلقائيًا. اكتب سطر اختياري لكل عملية في Apple Wallet." : "Apple Wallet includes the new balance. Add an optional line for each balance change.") : "These Apple Wallet messages go out after a stamp, when a reward is ready, and when the card starts over. Leave a field blank to use BeLoyal’s message."}</p>
    </>}
    {!data && !error && <p className="mt-5 flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin"/> Loading messages…</p>}
    {data && <>{pharmacyMode && section !== "nearby" && <div className="mt-5 grid gap-4 lg:grid-cols-2">{([
      { key: "pharmacyMissingMessage", label: arabic ? "للعميل عند تسجيل دواء ناقص" : "Customer · when an item is missing",
        help: arabic ? "اكتب رسالة عامة. تُضاف أسماء الأدوية تلقائيًا فقط لمن وافقوا على عرضها في Apple Wallet." : "Keep this generic. Only opted-in Apple Wallet members get medication names added automatically." },
      { key: "pharmacyStaffReminder", label: arabic ? "للطبيب بعد ٢٤ ساعة" : "Doctor · after 24 hours",
        help: arabic ? "يظهر التذكير على بطاقة الإدارة في Apple Wallet إذا ظل الدواء ناقصًا. لا تكتب بيانات المرضى." : "The staff Apple Wallet pass gets a reminder only if an item is still missing. Leave patient details out." },
    ] as const).map(item => <label key={item.key} className="space-y-2 rounded-2xl border border-[var(--wallet-border,#e4e4e7)] p-4 text-sm">
      <span className="block font-medium">{item.label}</span>
      <textarea dir="auto" rows={3} maxLength={100} disabled={saving} className="w-full rounded-xl border border-[var(--wallet-border,#e4e4e7)] bg-[var(--wallet-surface,#fff)] p-3" value={data.settings[item.key] ?? DEFAULT_PHARMACY_MESSAGES[item.key]} onChange={event => edit(item.key, event.target.value)} />
      <span className="block text-xs opacity-75">{item.help}</span>
    </label>)}</div>}{!pharmacyMode && !points && section !== "nearby" && <div className="mt-6 grid gap-5 xl:grid-cols-3">{([
      { key: "stampSuffix", label: "After a stamp", placeholder: "Thanks for your visit", ready: false, reset: false },
      { key: "rewardSuffix", label: "When a reward is ready", placeholder: "Your next treat is on us 🎉", ready: true, reset: false },
      { key: "resetSuffix", label: "When the card starts over", placeholder: "A fresh start towards your next reward ✨", ready: false, reset: true },
    ] as const).map(item => <div key={item.key} className="rounded-2xl border border-[var(--wallet-border,#e4e4e7)] p-4 sm:p-5">
      <h3 className="text-sm font-semibold">{item.label}</h3>
      <p className="mt-3 flex items-start gap-2 rounded-xl bg-[var(--wallet-raised,#f4f4f5)] p-3 text-xs leading-5 text-[var(--wallet-secondary,#52525b)]"><LockKeyhole size={14} className="mt-0.5 shrink-0"/>{item.reset ? `The card goes back to 0/${data.target} automatically.` : item.ready ? `BeLoyal adds the stamp count and “${data.rewardName}” automatically.` : "BeLoyal adds the stamp count for you."}</p>
      <label htmlFor={`wallet-${item.key}`} className="mb-2 mt-4 block text-xs font-medium">Add your own line (optional)</label>
      <input id={`wallet-${item.key}`} type="text" maxLength={100} disabled={saving} value={data.settings[item.key] ?? ""} onChange={event => edit(item.key, event.target.value)} placeholder={item.placeholder} className="min-h-12 w-full rounded-xl border border-[var(--wallet-border,#e4e4e7)] bg-[var(--wallet-surface,#ffffff)] px-3 py-3 text-base outline-none focus:border-[var(--wallet-accent,#18181b)] focus:ring-2 focus:ring-black/10 sm:text-sm"/>
      <p className="mt-1 text-right text-xs text-[var(--wallet-muted,#71717a)]">{(data.settings[item.key] ?? "").length}/100</p>
      <p className="mt-4 text-[10px] font-semibold uppercase tracking-wider text-[var(--wallet-muted,#71717a)]">Example notification</p>
      <p className="mt-2 break-words rounded-xl bg-[var(--wallet-raised,#fafafa)] p-3 text-sm leading-6">{walletNotificationPreview(`${item.reset ? 0 : item.ready ? data.target : Math.min(3, Math.max(0, data.target - 1))}/${data.target}`, item.ready, data.rewardName, data.settings)}</p>
    </div>)}</div>}
    {points && section !== "nearby" && <div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-3">
      {([
        ["PURCHASE", carService ? (arabic ? "بعد الخدمة" : "After service") : arabic ? "بعد الشراء" : "After purchase", salon || carService ? (arabic ? "شكرًا لزيارتك!" : "Thanks for visiting!") : arabic ? "شكرًا لطلبك!" : "Thanks for your order!"],
        ["REDEMPTION", arabic ? "بعد الاستبدال" : "After redemption", arabic ? "استمتع بمكافأتك!" : "Enjoy your reward!"],
        ["REFUND", arabic ? "بعد استرداد المبلغ" : "After refund", arabic ? "تم تعديل رصيدك." : "Your balance has been adjusted."],
      ] as const).map(([kind,label,hint]) => {
        const line = data.settings.pointsMessages?.[kind] ?? "";
        const preview = pointsChangeMessage(!!data.firey, kind, data.settings).replace("%@", "150").replaceAll("%%", "%");
        return <label key={kind} className="block min-w-0 rounded-2xl border border-[var(--wallet-border,#ddd)] p-4">
          <span className="flex flex-wrap justify-between gap-2 text-sm font-semibold">{label}<span className="text-xs font-normal">{line.length}/100</span></span>
          <input dir="auto" maxLength={100} disabled={saving} value={line} placeholder={hint} onChange={event => {
            const value = event.target.value;
            setData(prev => prev && {...prev, settings:{...prev.settings, pointsMessages:{...prev.settings.pointsMessages, [kind]:value}}});
            setStatus("");
          }} className="my-3 min-h-12 w-full rounded-xl border border-[var(--wallet-border,#ddd)] bg-[var(--wallet-raised,#fafafa)] px-3 text-base"/>
          <span className="block text-xs font-semibold">{arabic ? "معاينة" : "Preview"}</span>
          <span dir="auto" className="mt-1 block wrap-anywhere text-sm leading-6">{preview}</span>
        </label>;
      })}
    </div>}
    {editNearbyMessages && (!section || section === "nearby") && (
      <div className="mt-5 space-y-4 rounded-2xl border border-[var(--wallet-border,#e4e4e7)] p-4 sm:p-5">
        <div>
          <h3 className="text-sm font-semibold">{t("Nearby Notifications")}</h3>
          <p className="mt-2 text-xs text-[var(--wallet-muted,#71717a)]">
            {t(locations.length === 0 ? "No nearby reminders configured." : data.settings.nearbyEnabled ? "Nearby reminders enabled" : "Reminders disabled")}
          </p>
        </div>
        <p className="text-sm text-[var(--wallet-muted,#71717a)]">{t("Wallet may show a saved card near a branch, depending on device permissions. Apple Wallet uses your wording. Google Wallet chooses its own wording.")}</p>
        {locations.map((location, index) => (
          <div key={index}>
          {data.canEditPin && <label className="mb-3 block text-sm font-semibold">
            {arabic ? "رابط الفرع على خرائط جوجل" : "Branch Google Maps link"}
            <input type="url" dir="ltr" maxLength={1200} disabled={saving}
              value={pinDrafts[index] ?? location.mapsUrl ?? ""}
              onChange={event => {
                const value = event.target.value;
                setPinDrafts(previous => ({...previous, [index]:value}));
                setStatus("");
              }}
              className="mt-2 min-h-12 w-full rounded-xl border border-[var(--wallet-border,#e4e4e7)] bg-[var(--wallet-surface,#ffffff)] px-3 text-base sm:text-sm" />
          </label>}
          <label className="block text-sm font-semibold">
            {location.name}
            <input type="text" dir="auto" maxLength={100} disabled={saving}
              value={nearbyDrafts[index] ?? location.message}
              onChange={event => {
                const value = event.target.value;
                setNearbyDrafts(previous => ({ ...previous, [index]: value }));
                setStatus("");
              }}
              className="mt-2 min-h-12 w-full rounded-xl border border-[var(--wallet-border,#e4e4e7)] bg-[var(--wallet-surface,#ffffff)] px-3 text-base sm:text-sm" />
            <span className="mt-2 block rounded-lg bg-[var(--wallet-raised,#f4f4f5)] p-3">
              <span className="mb-1 block text-[var(--wallet-muted,#71717a)]">{t("Apple Wallet preview")}</span>
              <span dir="auto" className="block break-words">{nearbyDrafts[index] ?? location.message}</span>
            </span>
          </label>
          </div>
        ))}
        {locations.length > 0 && <button type="button" onClick={saveNearbyMessages}
          disabled={saving || !nearbyEdits.length || nearbyEdits.some(edit => !edit.message || edit.mapsUrl === "")}
          className="min-h-11 rounded-xl border border-[var(--wallet-border,#e4e4e7)] px-4 text-sm font-medium disabled:opacity-50">
          {data.canEditPin ? (arabic ? "حفظ الموقع والرسالة" : "Save location and message") : t("Save nearby messages")}
        </button>}
      </div>
    )}
    {!manageLocation && !editNearbyMessages && locations.length>0 && <div className="mt-5 rounded-2xl border p-4"><h3 className="text-sm font-semibold">Business locations</h3>{locations.map((l,i)=><div key={i} className="mt-3 text-sm">{l.name} · {data.settings.nearbyEnabled ? "Nearby reminders enabled" : "Reminders disabled"}</div>)}</div>}
    {manageLocation && <div className="mt-5 rounded-2xl border border-[var(--wallet-border,#e4e4e7)] p-4 sm:p-5">
      <h3 className="text-sm font-semibold">When a member is nearby</h3>
      <p className="mt-2 text-xs leading-5 text-[var(--wallet-muted,#71717a)]">Wallet may show the loyalty card on a member’s lock screen near a branch. The phone decides when the reminder appears.</p>
      <label className="mt-4 flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--wallet-accent,#18181b)]" checked={data.settings.nearbyEnabled ?? false} disabled={saving} onChange={event => edit("nearbyEnabled", event.target.checked)}/> Enable nearby card reminders</label>
      <p className="mt-3 text-xs text-[var(--wallet-muted,#71717a)]">{locations.length}/10 locations · All branches share the same loyalty card. Apple supports custom text; Google chooses its own reminder wording.</p>
      {locations.map((location,index)=><div key={index} className="mt-4 space-y-2 rounded-xl border p-3">
        <div className="flex items-center justify-between"><span className="text-xs font-semibold">Branch {index+1}</span><button type="button" disabled={saving} onClick={()=>setLocations(locations.filter((_,i)=>i!==index))} className="min-h-11 px-2 text-xs text-red-700">Remove</button></div>
        <label className="block text-xs">Branch name<input className="mt-1 w-full rounded-lg border p-3 text-sm" maxLength={80} value={location.name} disabled={saving} onChange={e=>setLocations(locations.map((l,i)=>i===index?{...l,name:e.target.value}:l))}/></label> 
        <label className="block text-xs">Google Maps link<input type="url" placeholder="https://maps.app.goo.gl/..." className="mt-1 w-full rounded-lg border p-3 text-sm" value={location.mapsUrl ?? ""} disabled={saving} onChange={e=>setLocations(locations.map((l,i)=>i===index?{...l,mapsUrl:e.target.value,latitude:NaN,longitude:NaN}:l))}/></label>
        {Number.isFinite(location.latitude)&&Number.isFinite(location.longitude)&&<p className="text-xs text-green-700">Location configured</p>}
        <label className="block text-xs">Apple nearby message<input className="mt-1 w-full rounded-lg border p-3 text-sm" maxLength={100} value={location.message} disabled={saving} onChange={e=>setLocations(locations.map((l,i)=>i===index?{...l,message:e.target.value}:l))}/></label>
      </div>)}
      <button type="button" disabled={saving||locations.length>=10} onClick={()=>setLocations([...locations,{name:"",latitude:NaN,longitude:NaN,message:"Your loyalty card is ready for your next visit."}])} className="mt-3 rounded-xl border px-4 py-3 text-sm disabled:opacity-40">+ Add branch</button>
      <p className="mt-3 text-xs text-[var(--wallet-muted,#71717a)]">Paste the Google Maps link for each branch. Device permissions and Wallet determine when reminders appear.</p>
    </div>}
    {section !== "nearby" && <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="max-w-xl text-xs leading-5 text-[var(--wallet-muted,#71717a)]">{arabic ? jordan ? "التغييرات رح تظهر مع التحديث الجاي للبطاقة." : "تظهر التغييرات عند تحديث الكارت." : "Changes appear on the next Wallet update."}</p><ActionButton onClick={save} pending={saving} icon={<Save size={16} />} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-[var(--wallet-accent,#18181b)] px-5 py-3 text-sm font-medium text-[var(--wallet-accent-text,#ffffff)] disabled:opacity-60">{manageLocation ? "Save messages and locations" : arabic ? "حفظ الرسائل" : "Save messages"}</ActionButton></div>}</>}
    {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
    <p role="status" className="mt-3 min-h-5 text-sm">{saving ? "Saving messages…" : status}</p>
  </section>;
}
