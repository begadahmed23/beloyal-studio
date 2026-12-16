"use client";
import { referralTarget } from "@/lib/hybrid/referral";
import { ReferralField } from "@/components/hybrid/ReferralField";
import { Welcome } from "@/components/hybrid/Welcome";
import type { Rules } from "@/lib/hybrid/rules";
import { PHARMACY_PROCESSING_CONSENT_TEXT, PHARMACY_WALLET_CONSENT_TEXT, PHARMACY_CONSENT_VERSION } from "@/lib/pharmacy/consent";
import { phoneDigits } from "@/lib/business/phone-digits";
import LanguageToggle, { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { fireyNashBrand, restaurantCategories } from "@/lib/business/points";
import type { BusinessType, RestaurantCategory } from "@prisma/client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { JoinTheme } from "./join-theme";
import { Check, LoaderCircle } from "lucide-react";
import { getLoyaltyProgressTarget } from "@/lib/business/loyalty-target";

type JoinFormProps = {
  cafeSlug: string;
  locationId?: string;
  cafeName: string;
  businessType: BusinessType;
  medicationConsentRequired?: boolean;
  hybrid?:boolean;
  club?: Pick<Rules,"standard"|"gold"> & {branch?:string};
  pointsMode?: boolean;
  restaurantCategory?: RestaurantCategory;
  theme: JoinTheme;
  rewardTarget: number;
  rewardName: string;
};

type FormMode = "join" | "recover";

type JoinResponse = {
  success?: boolean;
  token?: string;
  existingCustomer?: boolean;
  error?: string;
};

export default function JoinForm({
  cafeSlug,
  locationId,
  cafeName,
  businessType,
  medicationConsentRequired = false,
  hybrid,club,pointsMode,
  restaurantCategory,
  theme,
  rewardTarget,
  rewardName,
}: JoinFormProps) {
  const { t, dir, lang, arabic } = useBeLoyalLanguage();
  const router = useRouter();
  const [friendCode,setFriendCode]=useState<string>();
  useEffect(()=>{
    if(!hybrid)return;
    const initial=referralTarget(new URLSearchParams(window.location.search).get("ref")??"");
    if(initial)void Promise.resolve().then(()=>setFriendCode(previous=>previous??initial.slice(3)));
  },[hybrid]);
  const category = restaurantCategory && restaurantCategory !== "OTHER" ? restaurantCategories[restaurantCategory] : null;
  const firey = cafeSlug === fireyNashBrand.slug;
  const unitsArabic = firey ? "اللهب" : "النقاط";
  const pharmacy = businessType === "PHARMACY";
  const isBarbershop = businessType === "BARBERSHOP";
  const loyaltyTarget = getLoyaltyProgressTarget({
    businessType,
    rewardTarget,
  });
  const [mode, setMode] = useState<FormMode>("join");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [instagram, setInstagram] = useState("");
  const [birthday, setBirthday] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [pharmacyConsent, setPharmacyConsent] = useState(false);
  const [pharmacyWalletConsent, setPharmacyWalletConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [error, setError] = useState("");
  const [showConsentError, setShowConsentError] = useState(false);
  const consentAlert = useRef<HTMLDivElement>(null);
  const medicationConsentMissing = medicationConsentRequired && (!pharmacyConsent || !pharmacyWalletConsent);
  const consentError =
    mode === "join" && showConsentError && medicationConsentMissing
      ? (arabic ? "وافق على جميع الخانات لإنشاء البطاقة." : "Check every consent box to create your card.")
      : mode === "join" && showConsentError && (!privacyAccepted || !marketingConsent)
      ? !privacyAccepted && !marketingConsent
        ? t("Check both boxes to create your card.")
        : !privacyAccepted
          ? t("Check the membership box to create your card.")
          : t("Check the offers box to create your card.")
      : "";

  useEffect(() => {
    if (consentError) consentAlert.current?.scrollIntoView({ block: "nearest" });
  }, [consentError]);

  function handleConsentInvalid(event: FormEvent<HTMLInputElement>) {
    event.preventDefault();
    setShowConsentError(true);
  }
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cardReady, setCardReady] = useState(false);
  const formBusy = isSubmitting || cardReady;
  const submitting = useRef(false);

  function changeMode(nextMode: FormMode) {
    setMode(nextMode);
    setShowConsentError(false);
    setError("");
  }

  function handlePhoneChange(value: string) {
    setPhone(phoneDigits(value).slice(0, 11));
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (submitting.current || cardReady) return;
    setError("");

    if(hybrid && mode==="join" && friendCode && !referralTarget(friendCode)){
      setError(arabic?"راجعي كود الدعوة أو امسحيه.":"Check the referral code or leave it blank.");
      return;
    }
    const cleanPhone = phoneDigits(phone);
    const cleanInstagram = !pharmacy && mode === "join" ? instagram.trim().replace(/^@+/, "").toLowerCase() : "";

    if (mode === "recover" && !cleanPhone) {
      setError(t("Enter the phone number you used to create your card."));
      return;
    }

    if (pharmacy && !cleanPhone) {
      setError(t("Please enter a valid 11-digit phone number."));
      return;
    }

    if (!cleanPhone && !cleanInstagram) {
      setError(t("Please enter your phone number or Instagram username."));
      return;
    }

    if (cleanPhone && cleanPhone.length !== 11) {
      setError(t("Please enter a valid 11-digit phone number."));
      return;
    }

    if (
      cleanInstagram &&
      !/^[a-z0-9._]{1,30}$/.test(cleanInstagram)
    ) {
      setError(t("Please enter a valid Instagram username."));
      return;
    }

    const requestBody: {
      action: FormMode;
      locationId?: string;
      phone?: string;
      instagram?: string;
      name?: string;
      birthday?: string;
      privacyAccepted?: boolean;
      marketingConsent?: boolean;
      pharmacyWalletConsent?: boolean;
      pharmacyConsent?: typeof PHARMACY_CONSENT_VERSION;
    } = {
      action: mode,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      ...(cleanInstagram ? { instagram: cleanInstagram } : {}),
    };

    if (mode === "join") {
      const cleanName = name.trim();

      if (cleanName.length < 2) {
        setError(t("Please enter your full name."));
        return;
      }

      if (!birthday) {
        setError(t("Please select your birthday."));
        return;
      }

      if (!privacyAccepted || !marketingConsent || medicationConsentMissing) {
        setShowConsentError(true);
        return;
      }
      requestBody.locationId = locationId;
      requestBody.privacyAccepted = privacyAccepted;
      requestBody.marketingConsent = marketingConsent;
      if (medicationConsentRequired) {
        requestBody.pharmacyConsent = PHARMACY_CONSENT_VERSION;
        requestBody.pharmacyWalletConsent = pharmacyWalletConsent;
      }
      requestBody.name = cleanName;
      requestBody.birthday = birthday;
    }

    submitting.current = true;
    setIsSubmitting(true);

    try {
      const response = await fetch(`/api/join/${cafeSlug}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({...requestBody,referral:hybrid&&mode==="join"&&friendCode?.trim()?referralTarget(friendCode):undefined}),
      });

      const data = (await response.json()) as JoinResponse;

      if (!response.ok || !data.token) {
        setError(
          data.error ||
            t("Something went wrong. Please try again."),
        );
        return;
      }

      const welcomeQuery =
        mode === "join" && !data.existingCustomer
          ? "?welcome=1"
          : "";

      setCardReady(true);
      router.push(`/card/${data.token}${welcomeQuery}`);
    } catch (requestError) {
      console.error(
        "Loyalty card request failed:",
        requestError,
      );

      setError(
        t("We could not connect to the server. Please check your internet connection."),
      );
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  const inputClassName = `h-14 w-full rounded-2xl border px-4 text-base outline-none transition ${
    theme.light ? "placeholder:text-black/40" : "placeholder:text-white/40"
  }`;
  const inputStyle = {
    borderColor: theme.inputBorder,
    backgroundColor: theme.inputBackground,
    color: theme.textPrimary,
  };

  return (
    <div className={club?.standard.logo==="/brands/oja/logo.jpg"?"oja-enroll":undefined} lang={lang} dir={dir}>
      <div className="mb-3 flex justify-end"><LanguageToggle /></div>
      {club && <Welcome name={cafeName} {...club} arabic={arabic}/>}
      <div
        className="grid grid-cols-2 rounded-2xl border p-1"
        style={{
          borderColor: theme.border,
          backgroundColor: theme.surfaceRaised,
        }}
      >
        <button
          type="button"
          disabled={formBusy}
          aria-pressed={mode === "join"}
          onClick={() => changeMode("join")}
          className="min-h-12 rounded-xl px-3 text-sm font-semibold transition"
          style={{
            background:
              mode === "join"
                ? theme.primary
                : "transparent",
            color:
              mode === "join"
                ? theme.buttonText : theme.textMuted,
          }}
        >{t("Create a card")}</button>

        <button
          type="button"
          disabled={formBusy}
          aria-pressed={mode === "recover"}
          onClick={() => changeMode("recover")}
          className="min-h-12 rounded-xl px-3 text-sm font-semibold transition"
          style={{
            background:
              mode === "recover"
                ? theme.primary
                : "transparent",
            color:
              mode === "recover"
                ? theme.buttonText : theme.textMuted,
          }}
        >{t("I have a card")}</button>
      </div>

      {club ? <p className="my-5 text-sm">{mode==="recover" && t("Enter the phone number you used to create your card.")}</p> : <div className="mb-6 mt-5">
        <h1
          className="text-lg font-semibold"
          style={{ color: theme.textPrimary }}
        >
          {mode === "join"
            ? t("Create your loyalty card")
            : t("Open your existing card")}
        </h1>

        <p
          className="mt-1 text-sm leading-6"
          style={{ color: theme.textMuted }}
        >
          {mode === "join"
            ? arabic
              ? <>انضم لـ <bdi>{cafeName}</bdi> وابدأ {pointsMode ? `تجميع ${unitsArabic}` : isBarbershop ? "تسجيل زياراتك" : "تجميع الأختام"}.</>
              : pointsMode ? `Create your ${cafeName} membership to view your balance and rewards.` : `Join ${cafeName} and start collecting ${isBarbershop ? "visits" : "stamps"}.`
            : t("Enter the phone number you used to create your card.")}
        </p>
      </div>}

      {category && <p className="mb-3 text-center text-xs font-semibold" style={{ color: theme.textMuted }}>{arabic ? category.ar : category.en}</p>}
      <form onSubmit={handleSubmit} className="space-y-5">
        {mode === "join" && (
          <div>
            <label
              htmlFor="customer-name"
              className="mb-2 block text-sm font-medium"
              style={{ color: theme.textSecondary }}
            >{t("Full name")}</label>

            <input
              id="customer-name"
              name="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              enterKeyHint="next"
              placeholder={t("Your full name")}
              maxLength={80}
              required
              className={inputClassName}
              style={inputStyle}
            />
          </div>
        )}

        <div>
          <label
            htmlFor="customer-phone"
            className="mb-2 block text-sm font-medium"
            style={{ color: theme.textSecondary }}
          >{t("Phone number")}{!pharmacy && mode === "join" && <span style={{ color: theme.textMuted }}>{" " + t("(optional)")}</span>}
          </label>

          <input
            id="customer-phone"
            name="phone"
            type="tel"
            dir="ltr"
            value={phone}
            onChange={(event) =>
              handlePhoneChange(event.target.value)
            }
            autoComplete="tel"
            inputMode="numeric"
            enterKeyHint={
              mode === "recover" ? "go" : "next"
            }
            placeholder="01XXXXXXXXX"
            required={pharmacy || mode === "recover"}
            minLength={11}
            maxLength={11}
            className={inputClassName}
            style={inputStyle}
          />

          <p
            className="mt-2 text-xs"
            style={{ color: theme.textMuted }}
          >{t("Enter your 11-digit Egyptian phone number.")}</p>
        </div>

        {!pharmacy && mode === "join" && (
          <div>
            <label
              htmlFor="customer-instagram"
              className="mb-2 block text-sm font-medium"
              style={{ color: theme.textSecondary }}
            >
              Instagram <span style={{ color: theme.textMuted }}>{t("(optional)")}</span>
            </label>

            <input
              id="customer-instagram"
              name="instagram"
              type="text"
              value={instagram}
              onChange={(event) =>
                setInstagram(event.target.value.slice(0, 31))
              }
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="@username"
              dir="ltr"
              className={inputClassName}
              style={inputStyle}
            />

            <p
              className="mt-2 text-xs"
              style={{ color: theme.textMuted }}
            >{t("Phone or Instagram can be used to sign up. Add your phone number to reopen your card later.")}</p>
          </div>
        )}

        {mode === "join" && (
          <div>
            <label
              htmlFor="customer-birthday"
              className="mb-2 block text-sm font-medium"
              style={{ color: theme.textSecondary }}
            >{medicationConsentRequired ? (arabic ? "تاريخ الميلاد" : "Date of birth") : t("Birthday")}</label>

            <input
              id="customer-birthday"
              name="birthday"
              type="date"
              value={birthday}
              onChange={(event) =>
                setBirthday(event.target.value)
              }
              autoComplete="bday"
              required
              className={`${inputClassName} block min-w-0 max-w-full appearance-none focus-visible:ring-2 focus-visible:ring-primary/30
                [&::-webkit-date-and-time-value]:min-w-0 [&::-webkit-date-and-time-value]:text-start
                ${theme.light ? "[color-scheme:light]" : "[color-scheme:dark]"}`}
              style={inputStyle}
            />

            <p
              className="mt-2 text-xs"
              style={{ color: theme.textMuted }}
            >
              {medicationConsentRequired
                ? (arabic
                  ? "نستخدم تاريخ ميلادك للتحقق من عمرك قبل موافقتك على تسجيل الأدوية."
                  : "We use your date of birth to check your age before you consent to medication tracking.")
                : arabic ? <>تاريخ ميلادك بيساعد <bdi>{cafeName}</bdi> يقدّم لك مكافأة عيد الميلاد.</> : <>Your birthday helps {cafeName} provide birthday rewards.</>}
            </p>
          </div>
        )}

        {mode === "join" && (
          <>
          {hybrid && <ReferralField value={friendCode??""} onChange={setFriendCode} arabic={arabic} disabled={formBusy}/>}
          <div className="space-y-2 text-sm leading-5" style={{ color: theme.textSecondary }}>
            <label className="flex min-h-11 items-start gap-3 py-1.5">
              <input type="checkbox" required checked={privacyAccepted} onChange={event => setPrivacyAccepted(event.target.checked)}
                onInvalid={handleConsentInvalid} aria-invalid={Boolean(consentError) && !privacyAccepted}
                aria-describedby={consentError && !privacyAccepted ? "join-consent-error" : undefined}
                className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{t("I agree to the") + " "}<a href="/terms" target="_blank" rel="noopener noreferrer" className="underline">{arabic ? "الشروط والأحكام" : "Terms and Conditions"}</a>{arabic ? " و" : " and "}<a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">{t("Privacy Policy")}</a>{" " + t("and use of my data for loyalty membership.")}</span>
            </label>
            <label className="flex min-h-11 items-start gap-3 py-1.5">
              <input type="checkbox" required checked={marketingConsent} onChange={event => setMarketingConsent(event.target.checked)}
                onInvalid={handleConsentInvalid} aria-invalid={Boolean(consentError) && !marketingConsent}
                aria-describedby={consentError && !marketingConsent ? "join-consent-error" : undefined}
                className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{arabic ? <>أنا موافق على استلام عروض وإشعارات من <bdi>{cafeName}</bdi>.</> : <>I agree to receive offers and notifications from {cafeName}.</>}</span>
            </label>
            {medicationConsentRequired && <label className="flex min-h-11 items-start gap-3 py-1.5">
              <input type="checkbox" required checked={pharmacyConsent} onChange={event => setPharmacyConsent(event.target.checked)}
                onInvalid={handleConsentInvalid} className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{PHARMACY_PROCESSING_CONSENT_TEXT[arabic ? "ar" : "en"]}</span>
            </label>}
            {medicationConsentRequired && <label className="flex min-h-11 items-start gap-3 py-1.5">
              <input type="checkbox" required checked={pharmacyWalletConsent} onChange={event => setPharmacyWalletConsent(event.target.checked)}
                onInvalid={handleConsentInvalid} className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{PHARMACY_WALLET_CONSENT_TEXT[arabic ? "ar" : "en"]}</span>
            </label>}
            {consentError && (
              <div id="join-consent-error" ref={consentAlert} role="alert"
                className={`scroll-m-4 rounded-xl border px-3 py-2.5 text-sm font-medium leading-5 ${theme.light ? "border-rose-200 bg-rose-50 text-rose-900" : "border-rose-300/35 bg-rose-950 text-rose-100"}`}>
                {consentError}
              </div>
            )}
          </div></>
        )}
        {error && (
          <div role="alert" className="rounded-2xl border border-red-400/25 bg-red-500/10 px-4 py-3">
            <p className={`text-sm leading-5 ${theme.light ? "text-red-800" : "text-red-200"}`}>
              {t(error)}
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={formBusy}
          aria-busy={isSubmitting}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold transition hover:brightness-110 active:opacity-80 disabled:cursor-not-allowed disabled:opacity-60"
          style={{
            background: theme.primary,
            color: theme.buttonText,
          }}
        >
          {cardReady ? <Check size={18} aria-hidden /> : isSubmitting ? <LoaderCircle size={18} aria-hidden className="motion-safe:animate-spin" /> : null}
          <span aria-live="polite">{cardReady
            ? arabic ? "الكارت جاهز" : "Card ready"
            : isSubmitting
            ? mode === "join"
              ? t("Creating your card...")
              : t("Finding your card...")
            : mode === "join"
              ? t("Agree and create my card")
              : t("Open my loyalty card")}</span>
        </button>

        {mode === "join" ? club?.standard.logo==="/brands/oja/logo.jpg" ? null : (
            <div
              className="rounded-2xl border px-4 py-4"
              style={{
                borderColor: theme.border,
                backgroundColor: theme.accentSoft,
              }}
            >
              <p
                className="text-center text-sm leading-6"
                style={{ color: theme.textSecondary }}
              >
                {hybrid?(arabic?"كل حصة فردية مدفوعة بختم. الباقات بتكسبك نقاط.":"Earn stamps on paid singles and points on packages. Use unlocked gifts in either club."):pointsMode
                  ? arabic ? "اعرض كود العضوية عند الدفع." : "Show your membership QR at checkout."
                  : <>{arabic
                  ? `${isBarbershop ? "سجّل" : "اجمع"} ${loyaltyTarget} ${isBarbershop ? "زيارات مدفوعة" : "أختام"} واستلم المكافأة في زيارتك الجاية `
                  : isBarbershop
                  ? `Complete ${loyaltyTarget} paid visits, then redeem on your next visit: `
                  : `Collect ${loyaltyTarget} ${loyaltyTarget === 1 ? "stamp" : "stamps"}, then redeem on your next visit: `}
                <span
                  className="font-medium"
                  style={{ color: theme.textPrimary }}
                >
                  <bdi>{rewardName}</bdi>
                </span>
                .</>}
              </p>
            </div>

        ) : (
          <p
            className="text-center text-xs leading-5"
            style={{ color: theme.textMuted }}
          >
            {arabic ? <>سجّلت من غير رقم موبايل؟ اطلب رابط الكارت من <bdi>{cafeName}</bdi>.</> : <>Signed up without a phone number? Ask {cafeName} for your card link.</>}
          </p>
        )}
      </form>
    </div>
  );
}
