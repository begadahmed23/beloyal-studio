"use client";

import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { PHARMACY_PROCESSING_CONSENT_TEXT, PHARMACY_WALLET_CONSENT_TEXT } from "@/lib/pharmacy/consent";

export type ConsentSelection = { processing: boolean; wallet: boolean; ageConfirmed?: true };
export const noStaffConsent: ConsentSelection = { processing: false, wallet: false };

export default function StaffConsentFields({ value, onChange, disabled }: {
  value: ConsentSelection;
  onChange: (value: ConsentSelection) => void;
  disabled?: boolean;
}) {
  const { arabic } = useBeLoyalLanguage();
  const locale = arabic ? "ar" : "en";
  return <fieldset disabled={disabled} className="space-y-3 rounded-xl border border-border p-4 text-sm">
    <legend className="px-1 font-semibold">{arabic ? "الموافقة على متابعة الأدوية" : "Medication consent"}</legend>
    <p className="text-muted-foreground">{arabic ? "تحقق من هوية العميل واعرض عليه النص. سجّل فقط ما وافق عليه كتابةً." :
      "Verify the member’s identity, show them the statements, and record only what they agreed to in writing."}</p>
    <label className="flex items-start gap-2">
      <input className="mt-1 size-4 shrink-0" type="checkbox" checked={value.processing}
        onChange={event => onChange(event.target.checked ? { ...value, processing: true, ageConfirmed: true } : noStaffConsent)} />
      <span>{arabic ? "تحققت من أن عمر العميل ١٥ سنة أو أكثر. " : "I verified the customer is 15 or older. "}{PHARMACY_PROCESSING_CONSENT_TEXT[locale]}</span>
    </label>
    <label className="flex items-start gap-2">
      <input className="mt-1 size-4 shrink-0" type="checkbox" checked={value.wallet} disabled={!value.processing}
        onChange={event => onChange({ ...value, wallet: event.target.checked })} />
      <span>{PHARMACY_WALLET_CONSENT_TEXT[locale]}</span>
    </label>
  </fieldset>;
}
