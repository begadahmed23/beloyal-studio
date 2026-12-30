"use client";
import { isJordan, formatJordanPhone, jordanPhone, validJordanPhone } from "@/lib/business/jordan";
import { PHARMACY_CONSENT_VERSION } from "@/lib/pharmacy/consent";
import StaffConsentFields, { noStaffConsent } from "@/components/pharmacy/StaffConsentFields";
import { ReferralField } from "@/components/hybrid/ReferralField";
import { referralTarget } from "@/lib/hybrid/referral";
import { egyptianPhonePaste, phoneDigits } from "@/lib/business/phone-digits";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";

import { useRef, useState } from "react";
import {
  AlertCircle,
  Plus,
  UserPlus,
  X,
} from "lucide-react";

import { useCafeTheme } from "@/components/theme/CafeThemeProvider";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { ActionButton } from "@/components/ui/action-button";
import { Input } from "@/components/ui/input";

export default function NewCustomerDialog({ hybridLocations, onCreated, onDialogChange }: {
  onDialogChange?: (open: boolean) => void;
  hybridLocations?: { id: string; name: string }[];
  onCreated?: (customer: { id: string; publicToken: string }) => void;
} = {}) {
  const { t, arabic } = useBeLoyalLanguage();
  const { theme, cafe, pharmacyEnabled, userRole } = useCafeTheme();
  const jordan=isJordan(cafe.slug);
  const isBarbershop = cafe.businessType === "BARBERSHOP";
  const personLabel = isBarbershop ? "client" : "member";
  const salon = cafe.slug === "rony-el-soury" && cafe.loyaltyMode === "POINTS";
  const hybrid = cafe.loyaltyMode === "HYBRID";
  const oja = hybrid && (cafe.slug === "oja" || cafe.slug === "oja-demo");
  const [locationId, setLocationId] = useState("");
  const [referral, setReferral] = useState("");
  const branch = hybridLocations?.find(location => location.id === locationId) ?? hybridLocations?.[0];

  const [walletToken, setWalletToken] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [consent, setConsent] = useState(noStaffConsent);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(!hybrid && userRole === "CAFE_ADMIN");
  const pharmacyConsentRequired = cafe.businessType === "PHARMACY" && pharmacyEnabled;
  const allConsentsChecked = privacyAccepted && marketingConsent &&
    (!pharmacyConsentRequired || (userRole === "CAFE_ADMIN" && consent.processing && consent.wallet));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [instagram, setInstagram] = useState("");
  const [birthday, setBirthday] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const requestInFlight = useRef(false);
  const createdMember = useRef<{ id: string; publicToken: string } | null>(null);

  function resetForm() {
    setWalletToken(null);
    setLinkCopied(false);
    setName("");
    setPhone("");
    setInstagram("");
    setBirthday("");
    setReferral("");
    setConsent(noStaffConsent);
    setPrivacyAccepted(false);
    setMarketingConsent(!hybrid && userRole === "CAFE_ADMIN");
    setError("");
  }

  function closeDialog() {
    if (requestInFlight.current) return;
    onDialogChange?.(false);
    const member = createdMember.current;
    createdMember.current = null;
    resetForm();
    setOpen(false);
    if (member) onCreated?.(member);
  }

  async function createMember() {
    if (requestInFlight.current) return;
    const cleanName = name.trim();
    const cleanPhone = jordan ? jordanPhone(phone) : phone.trim();
    const cleanInstagram = instagram
      .trim()
      .replace(/^@+/, "")
      .toLowerCase();

    setError("");
    if (!allConsentsChecked) {
      setError(arabic ? "يجب تسجيل موافقة العميل على جميع الخانات قبل إنشاء العضوية." : "Record the customer’s agreement to every consent before creating the member.");
      return;
    }

    if (!cleanName || !birthday) {
      setError(t("Please enter the name and birthday."));
      return;
    }

    if ((oja || salon) && !/^01\d{9}$/.test(cleanPhone)) {
      setError(t("Please enter a valid 11-digit phone number."));
      return;
    }
    if ((hybrid || salon) && referral && !referralTarget(referral, salon)) {
      setError(arabic ? "راجعي كود الدعوة أو امسحيه." : "Check the referral code or leave it blank.");
      return;
    }
    if (!cleanPhone) {
      setError(
        t("Please enter your phone number.")
      );
      return;
    }

    if (cleanPhone && (jordan ? !validJordanPhone(cleanPhone) : !/^\d{11}$/.test(cleanPhone))) {
      setError(
        t(jordan ? "Invalid Jordanian mobile number." : "Phone number must contain exactly 11 digits.")
      );
      return;
    }

    if (
      cleanInstagram &&
      !/^[a-z0-9._]{1,30}$/.test(cleanInstagram)
    ) {
      setError(
        t("Please enter a valid Instagram username.")
      );
      return;
    }

    requestInFlight.current = true;
    try {
      setLoading(true);

      const response = await fetch("/api/customers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: cleanName,
          ...(cleanPhone ? { phone: cleanPhone } : {}),
          ...(cleanInstagram
            ? { instagram: cleanInstagram }
            : {}),
          birthday,
          ...(hybrid && branch && { hybridLocationId: branch.id }),
          ...((hybrid || salon) && referral && { referral: referralTarget(referral, salon) }),
          privacyAccepted,
          marketingConsent,
          ...(pharmacyConsentRequired && userRole === "CAFE_ADMIN" && consent.processing && {
            pharmacyConsent: { version: PHARMACY_CONSENT_VERSION, processing: true, wallet: consent.wallet },
          }),
        }),
      });

      const responseText = await response.text();

      let data: { id?: string; message?: string; appleWalletAvailable?: boolean; publicToken?: string; walletHandoff?: string } = {};

      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error(
            "The server returned an invalid response."
          );
        }
      }

      if (!response.ok) {
        throw new Error(
          salon && arabic && data.message === "Check the referral code or phone number." ? "راجعي كود الدعوة أو رقم موبايل صاحبة الدعوة." : data.message || `Failed to create ${personLabel}.`
        );
      }

      resetForm();
      if ((hybrid || cafe.businessType === "PHARMACY") && data.publicToken) {
        const link = new URL(`/card/${encodeURIComponent(data.publicToken)}`, window.location.origin);
        if (data.walletHandoff) link.hash = `wallet=${data.walletHandoff}`;
        setWalletToken(link.href);
      }
      else { setOpen(false); onDialogChange?.(false); }

      if (data.id && data.publicToken) {
        if (hybrid) createdMember.current = { id: data.id, publicToken: data.publicToken };
        else onCreated?.({ id: data.id, publicToken: data.publicToken });
      }
      window.dispatchEvent(new Event("members-updated"));
    } catch (error) {
      console.error(error);

      setError(
        error instanceof Error
          ? error.message
          : `Something went wrong while creating the ${personLabel}.`
      );
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  }

  const inputStyle = {
    borderColor: theme.inputBorder,
    backgroundColor: theme.inputBackground,
    color: theme.textPrimary,
    borderRadius: theme.radiusMedium,
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError("");
          onDialogChange?.(true);
          setOpen(true);
        }}
        className={hybrid ? "hy-add-member" : "flex h-11 w-full touch-manipulation items-center justify-center gap-2 px-5 text-sm font-semibold transition duration-150 active:opacity-80 hover:opacity-90 sm:w-auto"}
        style={hybrid ? undefined : {
          backgroundColor: theme.accent,
          color: theme.buttonText,
          borderRadius: theme.radiusMedium,
        }}
      >
        {hybrid ? <UserPlus size={19} strokeWidth={1.8} aria-hidden /> : <Plus size={18} />}
        <span>{hybrid ? (arabic ? "إضافة عضو" : "Add member") : t(isBarbershop ? "New Client" : "New Member")}</span>
      </button>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (loading) {
            return;
          }

          if (nextOpen) setOpen(true);
          else closeDialog();
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="fixed bottom-2 left-2 top-auto z-50 flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-[28px] border p-0 shadow-[0_28px_90px_rgba(0,0,0,0.34)] sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[90vh] sm:w-[calc(100%-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.surface,
            color: theme.textPrimary,
          }}
        >
          <div
            className="shrink-0 px-4 pb-4 pt-3 sm:px-6 sm:pb-5 sm:pt-5"
            style={{
              background: `linear-gradient(145deg, ${theme.accentSoft}, ${theme.surface} 72%)`,
            }}
          >
            <div
              className="mx-auto mb-3 h-1 w-9 rounded-full opacity-70 sm:hidden"
              style={{ backgroundColor: theme.textMuted }}
            />

            <DialogHeader>
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.buttonText,
                      boxShadow: `0 10px 24px ${theme.accent}28`,
                    }}
                  >
                    <UserPlus size={18} />
                  </div>

                  <div className="min-w-0 text-start">
                    <DialogTitle
                      className="text-xl font-semibold tracking-[-0.025em] sm:text-2xl"
                      style={{ color: theme.textPrimary }}
                    >
                      {t(isBarbershop ? "New client" : "New member")}
                    </DialogTitle>
                    <p className="mt-1 text-sm" style={{ color: theme.textMuted }}>
                      {salon && arabic ? <>سجّلي عضوة جديدة في برنامج <bdi>{cafe.name}</bdi>.</> : <>Add them to {cafe.name}&apos;s loyalty program.</>}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeDialog}
                  disabled={loading}
                  aria-label={salon && arabic ? "إغلاق" : `Close new ${personLabel} dialog`}
                  className="flex h-9 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full border transition duration-150 active:opacity-80 hover:opacity-80 disabled:opacity-50"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.surface,
                    color: theme.textSecondary,
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </DialogHeader>
          </div>

          {walletToken ? <div className="min-h-0 overflow-y-auto space-y-3 px-4 py-5 sm:px-6">
            <p className="font-semibold">Member created</p>
            <p className="text-sm text-muted-foreground">{hybrid ? "Send this private membership card link directly to the member so they can add it to their Wallet." : "Send this private card link directly to the customer. The Wallet invitation expires after 24 hours and can only be claimed once. Do not forward it."}</p>
            <Input value={walletToken} readOnly dir="ltr" aria-label="Private customer card link" onFocus={event => event.target.select()} />
            <button type="button" className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground" onClick={async () => {
              try { await navigator.clipboard.writeText(walletToken); setLinkCopied(true); }
              catch { setLinkCopied(false); }
            }}>{linkCopied ? "Copied" : "Copy customer card link"}</button>
            <button type="button" className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground" onClick={closeDialog}>{oja && userRole === "CASHIER" ? (arabic ? "فتح العضوية" : "Open member") : "Done"}</button>
          </div> : <>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
            {error && !oja && (
              <div
                className="flex items-start gap-3 border px-4 py-3 text-sm"
                style={{
                  borderColor: `${theme.danger}45`,
                  backgroundColor: `${theme.danger}12`,
                  color: theme.danger,
                  borderRadius: theme.radiusMedium,
                }}
              >
                <AlertCircle
                  size={17}
                  className="mt-0.5 shrink-0"
                />

                <p role="alert">{t(error)}</p>
              </div>
            )}

            <div>
              <label htmlFor="new-member-name"
                className="mb-2 block text-sm font-medium"
                style={{
                  color: theme.textSecondary,
                }}
              >{t("Full name")}</label>

              <Input
                id="new-member-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);

                  if (error) {
                    setError("");
                  }
                }}
                placeholder="Ahmed Mohamed"
                autoComplete="name"
                disabled={loading}
                className="h-12 border text-base outline-none placeholder:opacity-50 focus-visible:ring-0 focus-visible:ring-offset-0"
                style={inputStyle}
              />
            </div>

            <div>
              <label htmlFor="new-member-phone"
                className="mb-2 block text-sm font-medium"
                style={{
                  color: theme.textSecondary,
                }}
              >{t("Phone number")}{" "}
                <span style={{ color: theme.textMuted }}>{t("(required)")}</span>
              </label>

              <Input
                id="new-member-phone"
                onPaste={salon ? event => {
                  const next = egyptianPhonePaste(event.clipboardData.getData("text"));
                  if (next === undefined) return;
                  event.preventDefault();
                  setPhone(next ?? "");
                  setError(next ? "" : arabic ? "اكتبي رقم موبايل من ١١ رقم يبدأ بـ 01." : "Enter 11 digits starting with 01.");
                } : undefined}
                value={jordan ? formatJordanPhone(phone) : phone}
                onChange={(event) => {
                  const digits = jordan ? jordanPhone(event.target.value) : phoneDigits(event.target.value).slice(0,11);
                  if (jordan && digits.length > 10) return;

                  setPhone(digits);

                  if (error) {
                    setError("");
                  }
                }}
                type="tel"
                required
                dir="ltr"
                inputMode="numeric"
                maxLength={jordan ? 32 : 11}
                placeholder={jordan?"079 123 4567":"01012345678"}
                autoComplete="tel"
                disabled={loading}
                className="h-12 border text-base outline-none placeholder:opacity-50 focus-visible:ring-0 focus-visible:ring-offset-0"
                style={inputStyle}
              />

              <div className="mt-2 flex items-center justify-between gap-3">
                <p
                  className="text-xs"
                  style={{
                    color: theme.textMuted,
                  }}
                >
                  {jordan ? "079 123 4567 / +962 79 123 4567" : t("Enter your 11-digit Egyptian phone number.")}
                </p>

                <p
                  className="text-xs tabular-nums"
                  style={{
                    color:
                      phone.length === (jordan?10:11)
                        ? theme.success
                        : theme.textMuted,
                  }}
                >
                  {phone.length}/{jordan?10:11}
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="new-member-instagram"
                className="mb-2 block text-sm font-medium"
                style={{
                  color: theme.textSecondary,
                }}
              >
                {salon && arabic ? "إنستجرام" : "Instagram"}{" "}
                <span style={{ color: theme.textMuted }}>{t("(optional)")}</span>
              </label>

              <Input
                id="new-member-instagram"
                value={instagram}
                onChange={(event) => {
                  setInstagram(
                    event.target.value
                      .replace(/^@+/, "")
                      .slice(0, 30),
                  );

                  if (error) {
                    setError("");
                  }
                }}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="@username"
                dir="ltr"
                disabled={loading}
                className="h-12 border text-base outline-none placeholder:opacity-50 focus-visible:ring-0 focus-visible:ring-offset-0"
                style={inputStyle}
              />

              <p
                className="mt-2 text-xs"
                style={{
                  color: theme.textMuted,
                }}
              >
                {t("Your phone number is required to reopen your card later.")}
              </p>
            </div>

            <div>
              <label htmlFor="new-member-birthday"
                className="mb-2 block text-sm font-medium"
                style={{
                  color: theme.textSecondary,
                }}
              >{t("Birthday")}</label>

              <Input
                id="new-member-birthday"
                type="date"
                value={birthday}
                onChange={(event) => {
                  setBirthday(event.target.value);

                  if (error) {
                    setError("");
                  }
                }}
                disabled={loading}
                className="h-12 border text-base outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                style={inputStyle}
              />
            </div>

            {hybrid && hybridLocations && hybridLocations.length > 1 && (
              <label className="grid gap-2 text-sm font-medium">
                {arabic ? "الفرع" : "Branch"}
                <select value={branch?.id ?? ""} onChange={event => setLocationId(event.target.value)} disabled={loading}
                  className="h-12 border px-3" style={inputStyle}>
                  {hybridLocations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
                </select>
              </label>
            )}
            {(hybrid || salon) && <ReferralField salon={salon} staff={salon} value={referral} onChange={setReferral} arabic={arabic} disabled={loading}/>}
            <fieldset disabled={loading} className="space-y-3 rounded-xl border p-4 text-sm leading-5" style={{ borderColor: theme.border, color: theme.textSecondary }}>
              <legend className="px-1 font-semibold">{arabic ? "موافقة العميل" : "Customer consent"}</legend>
              <p>{arabic ? "اعرض النصوص على العميل. بإنشاء العضوية، تؤكد أن العميل وافق على جميع الخيارات المحددة." : "Show these statements to the customer. By creating the member, you confirm the customer agreed to every selected option."}</p>
              <label className="flex min-h-11 items-start gap-3 py-1.5">
                <input type="checkbox" required checked={privacyAccepted} onChange={event => setPrivacyAccepted(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
                <span>{t("I agree to the") + " "}<a href="/terms" target="_blank" rel="noopener noreferrer" className="underline">{arabic ? "الشروط والأحكام" : "Terms and Conditions"}</a>{arabic ? " و" : " and "}<a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">{t("Privacy Policy")}</a>{" " + t("and use of my data for loyalty membership.")}</span>
              </label>
              <label className="flex min-h-11 items-start gap-3 py-1.5">
                <input type="checkbox" required checked={marketingConsent} onChange={event => setMarketingConsent(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
                <span>{arabic ? <>أنا موافق على استلام عروض وإشعارات من <bdi>{cafe.name}</bdi>.</> : <>I agree to receive offers and notifications from {cafe.name}.</>}</span>
              </label>
            </fieldset>
            {pharmacyConsentRequired && userRole !== "CAFE_ADMIN" && <p role="status" className="text-sm">{arabic ? "يجب أن يسجّل مدير الصيدلية الموافقة على متابعة الأدوية." : "A pharmacy administrator must record the medication consent."}</p>}
            {pharmacyConsentRequired && userRole === "CAFE_ADMIN" && <>
              <StaffConsentFields value={consent} onChange={setConsent} disabled={loading} />
            </>}
          </div>

          <div
            className="shrink-0 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-5"
            style={{
              backgroundColor: theme.surface,
              boxShadow: `0 -12px 28px ${theme.surface}F2`,
            }}
          >
            {oja && error && <p role="alert" className="mb-2 text-sm" style={{color:theme.danger}}>{t(error)}</p>}
            {oja && !error && !allConsentsChecked && <p className="mb-2 text-sm">
              {arabic ? "سجّل موافقة العضو على الخانتين لتفعيل الزر." : "Record the member’s agreement to both checkboxes to enable Create member."}
            </p>}
            <ActionButton
              type="button"
              onClick={createMember}
              pending={loading}
              disabled={!allConsentsChecked}
              icon={<UserPlus size={17} />}
              className="flex h-12 w-full touch-manipulation items-center justify-center gap-2 text-sm font-semibold transition duration-150 active:opacity-80 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                backgroundColor: theme.accent,
                color: theme.buttonText,
                borderRadius: theme.radiusMedium,
                boxShadow: `0 10px 24px ${theme.accent}24`,
              }}
            >
              {isBarbershop ? t("Create client") : t("Create member")}
            </ActionButton>
          </div>
          </>}
        </DialogContent>
      </Dialog>
    </>
  );
}
