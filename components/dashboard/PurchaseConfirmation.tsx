"use client";
import { currency } from "@/lib/business/jordan";
import MedicationChecklist, { useMedicationChecklist, type PharmacyMember } from "@/components/pharmacy/MedicationChecklist";
import type { PharmacyVisitInput } from "@/lib/pharmacy/input";
import { useId, useState, type ReactNode } from "react";
import { Check, Stamp } from "lucide-react";
import { earnedPoints, earningRateSchema, normalizePointsInput, purchaseAmountSchema } from "@/lib/business/points";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { useCafeTheme } from "@/components/theme/CafeThemeProvider";
import { ActionButton } from "@/components/ui/action-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Props = {
  onConfirm: (amount: number | null, pharmacyVisit?: PharmacyVisitInput, purchaseItem?: string) => void;
  pharmacyMember?: PharmacyMember;
  onCancel: () => void;
  submitting?: boolean;
  error?: string;
  checkout?: { cancelLabel?:string; title: string; description: ReactNode; action: string; unit: string;
    refund?: boolean; requiresAmount: boolean; allowed: boolean; rate?: string; onConfirm: (amount: string) => void; controls: ReactNode };
};

export default function PurchaseConfirmation({ onConfirm, onCancel, submitting = false, error, checkout, pharmacyMember }: Props) {
  const { t, arabic } = useBeLoyalLanguage();
  const { cafe, pharmacyEnabled } = useCafeTheme();
  const jordan = currency(cafe.slug) === "JOD";
  const isBarber = cafe.businessType === "BARBERSHOP";
  const fieldId = useId();
  const [amount, setAmount] = useState("");
  const pharmacy = pharmacyEnabled ? pharmacyMember : undefined;
  const medication = useMedicationChecklist(pharmacy);
  const validMedication = !pharmacy || medication.profile !== undefined;
  const normalized = normalizePointsInput(amount);
  const [item, setItem] = useState("");
  const details = jordan && !checkout && cafe.spendingTrackingEnabled;
  const paired = !details || Boolean(normalized) === Boolean(item.trim());
  const valid = checkout ? !checkout.requiresAmount || purchaseAmountSchema.safeParse(normalized).success
    : normalized === "" || (/^\d+(?:\.\d{1,2})?$/.test(normalized) && Number(normalized) <= 9999999999.99);
  const salon = !!checkout && (cafe.slug === "rony-el-soury" || cafe.slug === "point");
  const invalid = !valid && (!salon || normalized.length > 0);
  const preview = checkout?.requiresAmount && valid && checkout.rate && earningRateSchema.safeParse(checkout.rate).success
    ? earnedPoints(normalized, checkout.rate) : null;
  return (
    <Dialog open onOpenChange={open => { if (!open && !submitting) onCancel(); }}>
      <DialogContent
        className={`max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain border ${checkout ? "max-sm:top-2 max-sm:translate-y-0 max-sm:gap-4 max-sm:p-4" : ""}`}
        overlayClassName="bg-black/45 supports-backdrop-filter:backdrop-blur-[10px]"
        showCloseButton={false}
      >
        <DialogHeader className="min-w-0 wrap-anywhere">
          <DialogTitle className="text-xl font-semibold">{checkout?.title ?? t(isBarber ? "Confirm client visit" : "Confirm customer stamp")}</DialogTitle>
          <DialogDescription>{checkout?.description ?? (details
            ? (arabic ? "إذا بدك تسجّل المبلغ، اكتب معه " + (isBarber ? "اسم الخدمة." : "اسم المنتج.") : "Enter the amount and " + (isBarber ? "service" : "product") + " together, or leave both blank.")
            : t(cafe.spendingTrackingEnabled ? "Enter the purchase amount if you have it." : "Review this visit before saving."))}</DialogDescription>
        </DialogHeader>
        <form className="min-w-0" onSubmit={event => {
          event.preventDefault();
          if (!valid || !paired || !validMedication || submitting) return;
          if (checkout) {
            if (checkout.allowed) checkout.onConfirm(normalized);
          } else onConfirm(normalized === "" ? null : Number(normalized),
            pharmacy && medication.profile ? { ...medication.profile, requestId: medication.requestId } : undefined, details ? item.trim() || undefined : undefined);
        }}>
          {pharmacy && <MedicationChecklist {...medication} member={pharmacy} busy={submitting} />}
          {checkout?.controls}
          {((!checkout && cafe.spendingTrackingEnabled) || checkout?.requiresAmount) && <>
          <label htmlFor={fieldId} className="block text-sm font-medium">{checkout?.refund ? jordan ? (arabic ? "مبلغ الاسترداد (د.أ)" : "Refund amount (JOD)") : (arabic ? "مبلغ الاسترداد (جنيه)" : "Refund amount (EGP)") : salon ? (arabic ? "المبلغ المدفوع (جنيه)" : "Amount paid (EGP)") : jordan ? (arabic?"قيمة الشراء (د.أ)":"Purchase amount (JOD)") : t("Purchase amount (EGP)")}</label>
          <input id={fieldId} inputMode="decimal" enterKeyHint="done" value={amount} onChange={event => setAmount(event.target.value)}
            disabled={submitting} dir={salon ? "ltr" : undefined} aria-invalid={invalid} required={checkout?.requiresAmount} placeholder={salon ? (arabic ? "مثال ٢٥٠" : "e.g. 250") : jordan ? (checkout ? "12.50" : arabic ? "اختياري، مثال 12.50 د.أ" : "Optional, e.g. 12.50 JOD") : checkout ? "250.00" : t("Optional, e.g. 250")}
            className={`mt-2 min-h-12 w-full rounded-xl border border-input bg-background px-3 text-base focus:outline-none focus:ring-2 focus:ring-ring ${salon && arabic ? "text-right" : ""}`} />
          {invalid && <p role="alert" className="mt-2 text-xs text-destructive">{t("Enter a valid amount with up to 2 decimal places.")}</p>}
          {details && <label className="mt-4 block text-sm font-medium">
            {isBarber ? (arabic ? "الخدمة" : "Service") : (arabic ? "المنتج" : "Product")}
            <input dir="auto" value={item} onChange={event => setItem(event.target.value)}
              disabled={submitting} required={!!normalized} maxLength={120}
              placeholder={isBarber ? (arabic ? "مثلاً قص شعر وتهذيب لحية" : "Haircut and beard trim") : (arabic ? "مثلاً كفر موبايل" : "Phone case")}
              className="mt-2 min-h-12 w-full rounded-xl border border-input bg-background px-3 text-base" />
          </label>}
          {preview !== null && <p className="mt-2 text-sm font-semibold text-primary" aria-live="polite">{salon ? (arabic ? `النقاط اللي هتتضاف: ${preview} نقطة` : `Points to add: ${preview}`) : arabic ? `الرصيد المضاف: ${preview} ${checkout?.unit}` : `+${preview} ${checkout?.unit}`}</p>}
          </>}
          {error && <p role="alert" className="mt-2 text-sm text-destructive">{t(error)}</p>}
          <div className={salon ? "mt-5 flex flex-row-reverse gap-2" : "mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end"}>
            <button type="button" disabled={submitting} onClick={onCancel} className="min-h-11 rounded-xl border border-border px-4 text-sm font-medium">{checkout?.cancelLabel ?? t("Cancel")}</button>
            <ActionButton type="submit" pending={submitting} disabled={!valid || !paired || !validMedication || checkout?.allowed === false} icon={checkout ? <Check size={16} /> : <Stamp size={16} />}
              className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50 ${salon ? "flex-1" : ""}`}>
              {checkout?.action ?? t(!cafe.spendingTrackingEnabled ? "Save visit & add stamp" : isBarber ? (normalized ? "Confirm & record visit" : "Record visit without amount") : (normalized ? "Confirm & add stamp" : "Add stamp without amount"))}
            </ActionButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
