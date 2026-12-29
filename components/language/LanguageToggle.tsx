"use client";

import { isJordan } from "@/lib/business/jordan";
import { createContext, useContext, useSyncExternalStore } from "react";
import { dashboardArabic } from "@/lib/business/dashboard-arabic";

const languageKey = "beloyal-language";
const languageEvent = "beloyal-language-change";

function subscribe(onChange: () => void) {
  window.addEventListener(languageEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(languageEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

let sessionArabic = false;

function getLanguage() {
  try {
    return window.localStorage.getItem(languageKey) === "ar";
  } catch {
    return sessionArabic;
  }
}
const serverLanguage = () => false;

const toArabic = (english: string) => dashboardArabic.get(english) ?? english;
const toEnglish = (english: string) => english;

export const JordanLanguage = createContext(false);
const jordanCopy: ReadonlyMap<string, string> = new Map([
  ["Loyalty rewards redeemed", "مكافآت الولاء المستبدلة"],
  ["Members who joined today", "الأعضاء اللي سجّلوا اليوم"],
  ["Customize your loyalty program. Each section saves independently.", "عدّل برنامج الولاء. كل قسم إله زر حفظ خاص فيه."],
  ["Your phone number is required to reopen your card later.", "لازم تدخل رقم موبايلك عشان تقدر ترجع تفتح بطاقتك."],
  ["Phone number must contain exactly 11 digits.", "اكتب رقم موبايل أردني من ١٠ أرقام ببدأ بـ 07."],
  ["Create a card", "سجّل هلا"],
  ["I have a card", "عندي بطاقة"],
  ["Create your loyalty card", "اعمل بطاقة الولاء الخاصة فيك"],
  ["Open your existing card", "افتح بطاقتك"],
  ["Enter the phone number you used to create your card.", "اكتب رقم الموبايل اللي سجّلت فيه."],
  ["Please enter a valid 11-digit phone number.", "اكتب رقم موبايل أردني صحيح من ١٠ أرقام."],
  ["Enter your 11-digit Egyptian phone number.", "اكتب رقم موبايلك الأردني من ١٠ أرقام."],
  ["Phone or Instagram can be used to sign up. Add your phone number to reopen your card later.", "سجّل برقم موبايلك عشان تقدر تفتح بطاقتك بعدين."],
  ["Check both boxes to create your card.", "وافق على الخيارين عشان تعمل بطاقتك."],
  ["Check the membership box to create your card.", "وافق على العضوية عشان تعمل بطاقتك."],
  ["Check the offers box to create your card.", "وافق على العروض عشان تعمل بطاقتك."],
  ["Agree and create my card", "موافق، اعمل بطاقتي"],
  ["Something went wrong. Please try again.", "صار خطأ. جرّب مرة ثانية."],
  ["We could not connect to the server. Please check your internet connection.", "تأكد من اتصالك بالإنترنت وجرّب مرة ثانية."],
  ["No loyalty card was found for this phone number.", "ما في بطاقة ولاء مرتبطة بهالرقم."],
  ["New today", "زباين جدد اليوم"],
  ["Scan a customer QR code using the camera", "امسح رمز الزبون بالكاميرا"],
  ["Manage today's loyalty activity from the counter.", "تابع حركة اليوم من شاشة الكاشير."],
  ["Stamp added", "تمّت إضافة الختم"],
  ["No members found", "ما في أعضاء مطابقين للبحث"],
  ["Request failed. Refresh history before trying again.", "تعذّر تنفيذ الطلب. حدّث سجل الإرسال قبل ما تحاول مرة ثانية."],
  ["Nearby messages saved. Wallet uses the new wording on its next card update.", "حفظنا الرسائل. النص الجديد رح يظهر مع التحديث الجاي للبطاقة."],
  ["Nearby settings changed. Refresh the page and try again.", "تغيّرت إعدادات الفروع. حدّث الصفحة وجرّب مرة ثانية."],
  ["Ask your business admin to assign you to a store to see its signup QR.", "اطلب من المدير يربط حسابك بفرع عشان تشوف رمز التسجيل الخاص فيه."],
  ["This removes the store from active use. Existing member and stamp history is kept. Add the same store name again to restore it.", "رح ينشال الفرع من القائمة النشطة ويضل سجل الأعضاء والأختام محفوظ. بتقدر ترجعه بإضافة نفس الاسم."],
  ["Choose a branch for this cashier.", "اختار فرع لهالكاشير."],
  ["Could not save the store location. Try again.", "ما قدرنا نحفظ الفرع. جرّب مرة ثانية."],
  ["Give each store a QR and NFC join link. The store appears on the new member’s profile.", "لكل فرع رمز QR ورابط NFC للتسجيل. اسم الفرع بظهر في بيانات العضو الجديد."],
  ["You can message members who saved a Wallet card and agreed to receive offers.", "بتقدر تراسل الأعضاء اللي حفظوا بطاقتهم في Wallet ووافقوا يستلموا العروض."],
  ["No Wallet members in this group yet", "لسا ما في أعضاء Wallet بهاي المجموعة"],
  ["Try another group or refresh the audience after a member saves their pass.", "جرّب مجموعة ثانية أو حدّث القائمة بعد ما العضو يحفظ البطاقة."],
  ["Hasn’t agreed to offers", "لسا ما وافق على العروض"],
  ["Example: We miss you! Stop by this week for a treat.", "مثال: اشتقنالك! مرّ علينا هالأسبوع، في مفاجأة بتستناك."],
  ["Members can see this on their Wallet card. Their phone may show an alert.", "رح تظهر الرسالة على بطاقة Wallet وممكن يوصل إشعار على الموبايل."],
  ["Your message will appear here.", "رسالتك رح تظهر هون."],
  ["No nearby reminders configured.", "لسا ما في تنبيهات قريبة."],
  ["Confirm customer stamp", "تأكيد ختم الزبون"],
  ["Confirm client visit", "تأكيد زيارة الزبون"],
  ["Enter the purchase amount if you have it.", "اكتب المبلغ إذا كان متوفر."],
  ["Purchase amount (EGP)", "المبلغ المدفوع (د.أ)"],
  ["Optional, e.g. 250", "اختياري، مثلاً 12.50 د.أ"],
  ["Record visit without amount", "سجّل الزيارة بدون مبلغ"],
  ["Add stamp without amount", "أضف ختم بدون مبلغ"],
  ["No campaigns sent yet.", "لسا ما أرسلت أي حملة."],
  ["Sent", "تم الإرسال"],
  ["Customer card", "بطاقة الزبون"],
  ["Sending your message… Keep this page open.", "جاري إرسال الرسالة… ضلّ على هاي الصفحة."],
  ["Still sending", "الإرسال لسا مستمر"],
  ["No members joined at this branch", "ما في أعضاء سجّلوا بهالفرع"],
  ["Try another signup branch.", "جرّب تختار فرع تسجيل ثاني."],
  ["Birthdays this week", "أعياد الميلاد هالأسبوع"],
  ["No card found for this phone number.", "ما في بطاقة مرتبطة بهالرقم."],
  ["We could not find a loyalty card with that phone number.", "ما في بطاقة ولاء مرتبطة بهالرقم."],
  ["A card already exists. To open it, use the phone number on your card or ask the business for your card link.", "بطاقتك موجودة. افتحها برقم الموبايل اللي سجّلت فيه أو اطلب الرابط من المحل."],
  ["Too many requests. Please wait before trying again.", "في طلبات كثيرة هلا. استنّى شوي وجرّب مرة ثانية."],
  ["Your loyalty code", "رمز الولاء الخاص فيك"],
  ["See your last 10 sends from the past 30 days.", "راجع آخر ١٠ رسائل تم إرسالها خلال آخر ٣٠ يوم."],
  ["Message removed from history.", "تم حذف الرسالة من السجل."],
  ["Only completed sends can be deleted.", "بتقدر تحذف الرسائل بعد ما يكتمل إرسالها."],
  ["Message history is unavailable.", "سجل الرسائل مش متاح هلا."],
  ["Sent messages will appear here.", "الرسائل المرسلة رح تظهر هون."],
  ["Members with a detected Wallet card.", "الأعضاء اللي حفظوا بطاقتهم في Wallet."],
  ["Today and the following six days.", "اليوم والأيام الستة الجاية."],
  ["Card unavailable", "البطاقة غير متاحة"],
  ["The browser could not copy the card link.", "ما قدر المتصفح ينسخ رابط البطاقة."],
  ["Native sharing is unavailable, so the message and link were copied.", "تم نسخ الرسالة والرابط لأن المشاركة المباشرة مش متاحة."],
  ["Failed to update member.", "تعذّر تعديل بيانات العضو. جرّب مرة ثانية."],
  ["Creating your card...", "جاري إنشاء البطاقة…"],
  ["Finding your card...", "جاري البحث عن البطاقة…"],
  ["Open my loyalty card", "افتح بطاقة الولاء"],
  ["Scan a card", "امسح البطاقة"],
  ["Try again", "جرّب مرة ثانية"],
  ["Loyalty card", "بطاقة الولاء"],
  ["Could not update the card. Try again.", "تعذّر تحديث البطاقة. جرّب مرة ثانية."],
  ["Could not remove the store. Try again.", "تعذّرت إزالة الفرع. حاول مرة ثانية."],
  ["No Wallet members match your search", "ما في أعضاء Wallet مطابقين للبحث"],
  ["Create a loyalty card", "اعمل بطاقة ولاء"],
  ["Unable to save settings.", "تعذّر حفظ الإعدادات. جرّب مرة ثانية."],
  ["Birthdays today and in the next 2 days.", "أعياد ميلاد اليوم واليومين الجايين."],
  ["No upcoming birthdays", "ما في أعياد ميلاد قريبة"],
  ["No birthdays today or in the next 2 days.", "ما في أعياد ميلاد اليوم أو اليومين الجايين."],
  ["Birthday today", "عيد ميلاده اليوم"],
  ["Card details", "تفاصيل البطاقة"],
  ["Refresh loyalty card", "حدّث بطاقة الولاء"],
  ["Failed to load loyalty card.", "تعذّر فتح بطاقة الولاء."],
  ["Loyalty card QR code", "QR بطاقة الولاء"],
  ["Birthdays today", "أعياد ميلاد اليوم"],
  ["Inactive · 14+ days", "غايبين ١٤ يوم أو أكثر"],
  ["Inactive · 30+ days", "غايبين ٣٠ يوم أو أكثر"],
  ["Scan again", "امسح مرة ثانية"],
  ["Celebrate today, in your business’s timezone.", "الأعضاء اللي عيد ميلادهم اليوم حسب توقيت نشاطك."],
  ["No recorded visit for at least 14 days.", "ما في زيارة مسجّلة من ١٤ يوم أو أكثر."],
  ["No recorded visit for at least 30 days.", "ما في زيارة مسجّلة من ٣٠ يوم أو أكثر."],
  ["Share failed", "تعذّرت مشاركة البطاقة"],
  ["Preparing card…", "جاري تجهيز البطاقة…"],
  ["Preparing Apple Wallet…", "جاري تجهيز البطاقة لـ Apple Wallet…"],
  ["Preparing Google Wallet…", "جاري تجهيز البطاقة لـ Google Wallet…"],
  ["Last day today", "آخر يوم اليوم"],
  ["Check the purchase amount and item.", "تأكد من المبلغ واسم الخدمة أو المنتج."],
]);
const toJordanian = (key: string) => jordanCopy.get(key) ?? toArabic(key);

export function useBeLoyalLanguage(slug?: string) {
  const jordan = useContext(JordanLanguage) || isJordan(slug);
  const arabic = useSyncExternalStore(subscribe, getLanguage, serverLanguage);
  return { arabic, jordan, lang: arabic ? "ar" : "en", dir: arabic ? "rtl" : "ltr",
    t: arabic ? (jordan ? toJordanian : toArabic) : toEnglish,
  } as const;
}

export default function LanguageToggle() {
  const { arabic } = useBeLoyalLanguage();

  return (
    <button type="button" dir="ltr" lang={arabic ? "en" : "ar"}
      aria-label={arabic ? "Switch to English" : "التبديل إلى العربية"}
      className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-current/20 px-2.5 text-xs font-semibold transition-opacity active:opacity-70"
      onClick={() => {
        sessionArabic = !arabic;
        try {
          window.localStorage.setItem(languageKey, sessionArabic ? "ar" : "en");
        } catch {
          // Keep the language switch usable when browser storage is blocked.
        }
        window.dispatchEvent(new Event(languageEvent));
      }}>
      {arabic ? "EN" : "عربي"}
    </button>
  );
}
