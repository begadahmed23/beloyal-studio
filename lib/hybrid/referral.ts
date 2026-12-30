import { phoneDigits } from "../business/phone-digits";

// Signup accepts a shareable code. Only authenticated staff can use a phone number.
export function referralTarget(raw: string, staff = false) {
  if (raw.length > 100) return "";
  const value = raw.trim().toUpperCase();
  const code = value.replace(/^BL-?/, "");
  if (/^[0-9A-F]{8}$/.test(code)) return "BL-" + code;
  if (!staff || !/^\+?[0-9٠-٩۰-۹ ()-]+$/.test(value)) return "";
  const phone = phoneDigits(value).replace(/^(?:0020|20)(?=1\d{9}$)/, "0");
  return /^01\d{9}$/.test(phone) ? phone : "";
}

// Rony's paste field accepts either the short code or the link copied from the card.
export function salonReferralTarget(raw: string, staff = false) {
  const text = raw.trim();
  if (text.length > 512) return "";
  const normalize = (value: string) => value
    .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  if (!/^https?:/i.test(text)) return referralTarget(normalize(text), staff);
  try {
    const url = new URL(text);
    if (!["getbeloyal.app", "www.getbeloyal.app", "localhost"].includes(url.hostname) ||
      url.pathname !== "/join/rony-el-soury") return "";
    return referralTarget(normalize(url.searchParams.get("ref") ?? ""));
  } catch {
    return "";
  }
}
