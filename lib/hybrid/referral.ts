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
