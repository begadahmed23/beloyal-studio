"use client";
import { CutRewards } from "@/components/loyalty/CutShave";
import { isJordan, jordanInput, jordanSuffix, validJordanPhone } from "@/lib/business/jordan";
import { isJo } from "@/lib/business/jo";
import { isBebo } from "@/lib/business/bebo";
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
import { Check, LoaderCircle, UserRound, Phone, AtSign, CakeSlice, Gift, CalendarDays, ChevronDown, X, ArrowLeft, ArrowRight, Heart, Sparkles } from "lucide-react";
import { getLoyaltyProgressTarget } from "@/lib/business/loyalty-target";

function isFutureBirthday(value: string) { return Date.parse(value) > Date.now(); }

type JoinFormProps = {
  guidedJoin?: boolean;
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
  stampRewards?:{at:number;reward:string;final:string};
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
  guidedJoin = false,
  cafeSlug,
  locationId,
  cafeName,
  businessType,
  medicationConsentRequired = false,
  hybrid,club,pointsMode,
  restaurantCategory,
  theme,
  rewardTarget,
  stampRewards, rewardName,
}: JoinFormProps) {
  const { t, dir, lang, arabic } = useBeLoyalLanguage();
  const router = useRouter();
  const barberCopy = cafeSlug==="cut-n-shave" || isJo({businessType,slug:cafeSlug}) || isBebo({ businessType, slug: cafeSlug });
  const standardSteps = !hybrid && (guidedJoin || (businessType === "BARBERSHOP" && !pointsMode));
  const themed = standardSteps && cafeSlug !== "mr-louran";
  const reviewStep = hybrid ? 4 : 3;
  const oja = guidedJoin || standardSteps || club?.standard.logo === "/brands/oja/logo.jpg";
  const jordan=isJordan(cafeSlug);
  const ojaPhoneRequired = cafeSlug === "oja" || cafeSlug === "oja-demo";
  const modal = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [backward, setBackward] = useState(false);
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
  const phoneRequired = pharmacy || ojaPhoneRequired || mode === "recover";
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

  const guided = oja && mode === "join";
  function move(next:number){
    const height = modal.current?.getBoundingClientRect().height;
    setBackward(next < step);
    setStep(next);
    setError("");
    setShowConsentError(false);
    requestAnimationFrame(()=>{
      const dialog = modal.current;
      if(dialog?.open && height && !window.matchMedia("(prefers-reduced-motion: reduce)").matches){
        const target = dialog.getBoundingClientRect().height;
        if(target!==height) dialog.animate(
          [{height:height+"px"},{height:target+"px"}],
          {duration:300,easing:"cubic-bezier(.2,.8,.2,1)"}
        );
      }
      const heading=modal.current?.querySelector<HTMLElement>("h2");
      heading?.focus({preventScroll:true});
      modal.current?.scrollTo(0,0);
    });
  }

  function changeMode(nextMode: FormMode) {
    setMode(nextMode);
    setShowConsentError(false);
    setError("");
  }

  function handlePhoneChange(value: string) {
    if (!jordan) return setPhone(phoneDigits(value).slice(0, 11));
    const next = jordanInput(value, !phone && phoneDigits(value).length >= 9);
    if (next !== null) setPhone(next);
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (submitting.current || cardReady) return;
    setError("");

    if(guided && step===0){
      if(name.trim().length<2)return setError(t("Please enter your full name."));
      return move(1);
    }
    if(hybrid && (!guided || step>=3) && mode==="join" && friendCode && !referralTarget(friendCode)){
      setError(arabic?"راجعي كود الدعوة أو امسحيه.":"Check the referral code or leave it blank.");
      return;
    }
    const cleanPhone = phoneDigits(phone);
    const cleanInstagram = !pharmacy && mode === "join" ? instagram.trim().replace(/^@+/, "").toLowerCase() : "";

    if (mode === "recover" && !cleanPhone) {
      setError(t("Enter the phone number you used to create your card."));
      return;
    }

    if (phoneRequired && !cleanPhone) {
      setError(jordan ? (arabic?"أدخل رقم موبايل أردني صحيح":"Enter a valid Jordanian mobile number.") : t("Please enter a valid 11-digit phone number."));
      return;
    }

    if (!cleanPhone && !cleanInstagram) {
      setError(t("Please enter your phone number or Instagram username."));
      return;
    }

    if (cleanPhone && (jordan ? !validJordanPhone(cleanPhone) : cleanPhone.length !== 11 || (ojaPhoneRequired && !/^01[0-9]{9}$/.test(cleanPhone)))) {
      setError(jordan ? (arabic?"أدخل رقم موبايل أردني صحيح":"Enter a valid Jordanian mobile number.") : t("Please enter a valid 11-digit phone number."));
      return;
    }

    if (
      cleanInstagram &&
      !/^[a-z0-9._]{1,30}$/.test(cleanInstagram)
    ) {
      setError(t("Please enter a valid Instagram username."));
      return;
    }

    if(guided && step<reviewStep){
      if(!jordan && cafeSlug !== "mr-louran" && cleanPhone && !/^01[0-9]{9}$/.test(cleanPhone))return setError(jordan ? (arabic?"أدخل رقم موبايل أردني صحيح":"Enter a valid Jordanian mobile number.") : t("Please enter a valid 11-digit phone number."));
      if(step===2 && (!birthday || isFutureBirthday(birthday)))return setError(t("Please select your birthday."));
      return move(step+1);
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

  const questions=standardSteps
    ? arabic ? ["اسمك إيه؟","نتواصل معاك إزاي؟","عيد ميلادك إمتى؟","بياناتك صح؟"]
      : ["What’s your name?","What’s your number?","When’s your birthday?","Does this look right?"]
    : arabic
    ? ["اسمك إيه؟","نتواصل معاكي إزاي؟","عيد ميلادك إمتى؟","معاكي كود دعوة؟","كل حاجة تمام؟"]
    : ["What’s your name?","How can we reach you?","When’s your birthday?","Have a friend’s code?","Does this look right?"];
  const SymbolIcon=guided ? (standardSteps ? [UserRound,Phone,CakeSlice,Heart] : [UserRound,AtSign,CakeSlice,Gift,Heart])[step] : Phone;
  const questionBody=(<>
        {oja && <div className="oja-question">
          <div className="oja-ornament"><SymbolIcon size={27} strokeWidth={1.6}/><Sparkles size={17}/></div>
          <h2 id="oja-question" tabIndex={-1}>{guided?questions[step]:t("Open your existing card")}</h2>
          {!guided && <p>{t("Enter the phone number you used to create your card.")}</p>}
          {guided && step===2 && <p>{medicationConsentRequired ? (arabic ? "بنستخدم تاريخ الميلاد للتأكد من السن قبل الموافقة على متابعة الأدوية." : "We check your age before you consent to medication tracking.") : arabic?(standardSteps?"علشان نحتفل بعيد ميلادك.":"علشان نحتفل معاكي في عيد ميلادك."):"So we can celebrate your special day."}</p>}
          {guided && !standardSteps && step===3 && <p>{arabic?"اكتبي الكود أو الصقيه هنا.":"Type or paste the code below."}</p>}
        </div>}
        {mode === "join" && (!guided || step===0) && (
          <div className={oja ? "oja-line" : undefined}>
            {oja && <UserRound aria-hidden size={19} strokeWidth={1.7}/>}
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
              placeholder={oja ? (arabic?"الاسم الأول واسم العائلة":"First and last name") : t("Your full name")}
              maxLength={80}
              required
              className={inputClassName}
              style={inputStyle}
            />
          </div>
        )}

        {(!guided || step===1) && <div className={oja ? "oja-line" : undefined}>
            {oja && <Phone aria-hidden size={19} strokeWidth={1.7}/>}
          <label
            htmlFor="customer-phone"
            className="mb-2 block text-sm font-medium"
            style={{ color: theme.textSecondary }}
          >{t("Phone number")}{mode === "join" && (!phoneRequired || ojaPhoneRequired) && <span style={{ color: theme.textMuted }}>{" " + t(phoneRequired ? "(required)" : "(optional)")}</span>}
          </label>

          <div dir="ltr" className={jordan ? "flex items-center gap-2 tabular-nums" : "contents"}>
            {jordan && <span className="shrink-0 text-[#eac682]">+962 7</span>}
          <input
            id="customer-phone"
            name="phone"
            type="tel"
            dir="ltr"
            value={jordan ? jordanSuffix(phone) : phone}
            aria-label={jordan ? t("Phone number") + " +962 7" : undefined}
            onPaste={jordan ? event => {
              const raw = event.clipboardData.getData("text");
              if (phoneDigits(raw).length < 8) return;
              event.preventDefault();
              const next = jordanInput(raw, true);
              if (next !== null) setPhone(next);
              else setError(arabic ? "أدخل رقم موبايل أردني صحيح" : "Enter a valid Jordanian mobile number.");
            } : undefined}
            onChange={(event) =>
              handlePhoneChange(event.target.value)
            }
            autoComplete="tel"
            inputMode="numeric"
            enterKeyHint={
              mode === "recover" ? "go" : "next"
            }
            placeholder={jordan?"XXXX XXXX":oja?"01X XXXX XXXX":"01XXXXXXXXX"}
            required={phoneRequired}
            minLength={jordan?9:11}
            maxLength={jordan?15:11}
            className={inputClassName}
            style={inputStyle}
          />
          </div>

          {!oja && <p
            className="mt-2 text-xs"
            style={{ color: theme.textMuted }}
          >{jordan ? "07XXXXXXXX / +962 7XXXXXXXX" : t("Enter your 11-digit Egyptian phone number.")}</p>}
        </div>}

        {!pharmacy && mode === "join" && (!guided || step===1) && (
          <div className={oja ? "oja-line" : undefined}>
            {oja && <AtSign aria-hidden size={19} strokeWidth={1.7}/>}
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

            {!oja && <p
              className="mt-2 text-xs"
              style={{ color: theme.textMuted }}
            >{ojaPhoneRequired ? t("Your phone number is required to reopen your card later.") : t("Phone or Instagram can be used to sign up. Add your phone number to reopen your card later.")}</p>}
          </div>
        )}

        {guided && step===1 && <p className="oja-contact">{phoneRequired ? t("Your phone number is required to reopen your card later.") : arabic?(standardSteps?"رقم الموبايل أو إنستجرام كفاية. بالموبايل تقدر تفتح الكارت تاني.":"رقم الموبايل أو إنستجرام كفاية. بالموبايل تقدري تفتحي الكارت تاني."):"Phone or Instagram is enough. Use your phone to reopen your card later."}</p>}
        {guided && step===2 && (
          <label className="oja-birthday">
            <CalendarDays size={21} aria-hidden/>
            <span aria-hidden>{birthday
              ? new Intl.DateTimeFormat(arabic?"ar-EG":"en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(birthday))
              : arabic?(standardSteps?"اختار تاريخ ميلادك":"اختاري تاريخ ميلادك"):"Choose your birthday"}</span>
            <ChevronDown size={18} aria-hidden/>
            <input id="customer-birthday" name="birthday" type="date" autoComplete="bday" required
              aria-label={arabic?(standardSteps?"اختار تاريخ ميلادك":"اختاري تاريخ ميلادك"):"Choose your birthday"}
              value={birthday} onChange={event=>setBirthday(event.target.value)}
              onClick={event=>{
                const input=event.currentTarget;
                if(input.showPicker){
                  try { input.showPicker(); event.preventDefault(); } catch { /* Keep native tap handling. */ }
                }
              }}/>
          </label>
        )}
        {mode === "join" && !guided && (
          <div className={oja ? "oja-line" : undefined}>
            {oja && <CakeSlice aria-hidden size={19} strokeWidth={1.7}/>}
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

            {!oja && <p
              className="mt-2 text-xs"
              style={{ color: theme.textMuted }}
            >
              {medicationConsentRequired
                ? (arabic
                  ? "نستخدم تاريخ ميلادك للتحقق من عمرك قبل موافقتك على تسجيل الأدوية."
                  : "We use your date of birth to check your age before you consent to medication tracking.")
                : arabic ? <>تاريخ ميلادك بيساعد <bdi>{cafeName}</bdi> يقدّم لك مكافأة عيد الميلاد.</> : <>Your birthday helps {cafeName} provide birthday rewards.</>}
            </p>}
          </div>
        )}

        {hybrid && mode==="join" && (!guided || step===3) &&
          <ReferralField value={friendCode??""} onChange={setFriendCode} arabic={arabic} disabled={formBusy}/>}
        {mode==="join" && (!guided || step===reviewStep) && (<>
          {guided && <div className="oja-review">
            {[name.trim(),[jordan && phone ? "+962 7 "+jordanSuffix(phone) : phone,instagram].filter(Boolean).join(" · "),birthday,friendCode|| (arabic?"بدون كود":"No referral code")].slice(0,reviewStep).map((answer,i)=>
              <button type="button" key={i} disabled={formBusy} onClick={()=>move(i)}>
                <bdi>{answer}</bdi><span>{arabic?"تعديل":"Edit"}</span>
              </button>)}
          </div>}
          <div className="space-y-2 text-sm leading-5" style={{ color: themed ? "inherit" : theme.textSecondary }}>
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
  </>);
  const fields=(
      <form onSubmit={handleSubmit} className="space-y-5">
        {oja && <div className="oja-modal-bar">
          {guided && step>0 ? <button type="button" aria-label={arabic?"رجوع":"Back"} disabled={formBusy} onClick={()=>move(step-1)}><ArrowLeft size={19} className="rtl:rotate-180"/></button> : <span/>}
          {guided ? <div className="oja-progress" aria-label={arabic?"خطوة "+(step+1)+" من "+(standardSteps?"٤":"٥"):"Step "+(step+1)+" of "+questions.length}>
            {questions.map((q,i)=><i key={q} data-done={step>=i}/>)}
          </div> : <span/>}
          <button type="button" disabled={formBusy} aria-label={arabic?"إغلاق":"Close"} onClick={()=>modal.current?.close()}><X size={18}/></button>
        </div>}
        {oja ? <div className="oja-step" key={mode+step} data-back={backward}>{questionBody}</div> : questionBody}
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
            : guided && step<reviewStep
              ? step===3 && !friendCode ? (arabic?"تخطّي":"Skip for now") : (arabic?"التالي":"Continue")
            : mode === "join"
              ? t("Agree and create my card")
              : t("Open my loyalty card")}</span>
          {oja && !formBusy && <ArrowRight size={19} aria-hidden className="rtl:rotate-180"/>}
        </button>

        {mode === "join" ? oja ? null : (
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
  );
  return (
    <div data-cut={jordan ? "" : undefined} className={themed?"oja-enroll business-enroll":oja?"oja-enroll":undefined} style={themed?{color:theme.textPrimary,"--join-primary":theme.primary,"--join-button-text":theme.buttonText} as React.CSSProperties:undefined} lang={lang} dir={dir}>
      <div className="mb-3 flex justify-end"><LanguageToggle /></div>
      {standardSteps && (pointsMode || (!isBarbershop && !stampRewards)) && <div className="px-2 text-center">
        <h2 className="text-2xl font-semibold">{pointsMode ? (arabic?"نقاطك ومكافآتك":"Your points and rewards") : <bdi>{rewardName}</bdi>}</h2>
        <p className="mt-3 text-sm leading-6" style={{color:theme.textSecondary}}>
          {pointsMode ? (arabic ? "سجّل علشان تتابع رصيدك والمكافآت المتاحة." : "Join to track your balance and available rewards.") :
            (arabic ? `اجمع ${loyaltyTarget} أختام علشان تفتح مكافأتك.` : `Collect ${loyaltyTarget} stamps to unlock your reward.`)}
        </p>
      </div>}
      {stampRewards && standardSteps && !pointsMode && <div className="text-center">
        {jordan ? <>
        <p className="mb-4 mt-2 text-sm text-[#ecdbbb]">{cafeSlug==="luxurious-phone" ? (arabic?"ختم واحد لكل زيارة مدفوعة.":"Earn one stamp per paid visit.") : arabic?"كل حلاقة مدفوعة بتضيف ختم لبطاقتك.":"Earn one stamp with each paid haircut."}</p>
        <CutRewards {...stampRewards} target={loyaltyTarget} arabic={arabic}/>
        </> : <>
          <p className="mb-3 text-sm">{arabic?"ختم واحد لكل زيارة مدفوعة.":"Earn one stamp per paid visit."}</p>
          <dl className="divide-y divide-current/20 border-y border-current/20 text-start">
            {[stampRewards.reward,stampRewards.final].map((name,i)=>
              <div key={i} className="flex items-baseline gap-4 py-3">
                <dt className="shrink-0 text-sm">{arabic?"الختم":"Stamp"} {i?loyaltyTarget:stampRewards.at}</dt>
                <dd className="min-w-0 font-semibold [overflow-wrap:anywhere]"><bdi>{name}</bdi></dd>
              </div>)}
          </dl>
        </>}
      </div>}
      {!stampRewards && standardSteps && isBarbershop && !pointsMode && <div className="text-center">
        <p className="text-xs tracking-wide opacity-80">{barberCopy ? (arabic ? "مكافأتك" : "Your reward") : arabic?"مكافأة الزيارات":"Your visit reward"}</p>
        <h2 className="mt-2 font-serif text-3xl text-inherit"><bdi>{rewardName}</bdi></h2>
        <p className="mt-2 text-sm leading-6 opacity-80">{barberCopy ? (arabic
          ? `كل زيارة مدفوعة ليها ختم. اجمع ${loyaltyTarget === 1 ? "ختم واحد" : loyaltyTarget === 2 ? "ختمين" : loyaltyTarget + (loyaltyTarget <= 10 ? " أختام" : " ختم")} واستمتع بمكافأتك في الزيارة اللي بعدها.`
          : `Collect ${loyaltyTarget} ${loyaltyTarget === 1 ? "stamp" : "stamps"}, one per paid visit. Enjoy your reward on your next visit.`)
          : arabic ? `بعد ${loyaltyTarget} زيارات مدفوعة، استلم مكافأتك في الزيارة التالية.` : `Complete ${loyaltyTarget} paid visits and redeem on your next visit.`}</p>
      </div>}
      {club && <Welcome name={cafeName} {...club} arabic={arabic}/>}
      {oja ? <div className="oja-start">
        <button type="button" onClick={()=>{changeMode("join");modal.current?.showModal()}}>
          {step ? (arabic?(standardSteps?"كمّل التسجيل":"كمّلي التسجيل"):"Continue signup") : barberCopy ? (arabic ? "سجّل دلوقتي" : "Get my card") : t("Create a card")} <ArrowRight size={19} className="rtl:rotate-180"/>
        </button>
        <button type="button" onClick={()=>{changeMode("recover");modal.current?.showModal()}}>{barberCopy ? (arabic ? "عندي كارت" : "I already have a card") : t("I have a card")}</button>
      </div> : <div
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
        >{barberCopy ? (arabic ? "عندي كارت" : "I already have a card") : t("I have a card")}</button>
      </div>}

      {oja ? null : club ? <p className="my-5 text-sm">{mode==="recover" && t("Enter the phone number you used to create your card.")}</p> : <div className="mb-6 mt-5">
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
      {oja ? <dialog ref={modal} className="oja-modal" aria-labelledby="oja-question"
        onCancel={event=>{if(formBusy)event.preventDefault()}}>{fields}</dialog> : fields}
    </div>
  );
}
