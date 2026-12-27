import { phoneDigits } from "./phone-digits";

export function isJordan(slug?: string) {
  return slug === "cut-n-shave" || slug === "luxurious-phone";
}
export function jordanPhone(value: string) {
  return phoneDigits(value).replace(/^(?:00)?962(?=7)/, "0");
}
export function validJordanPhone(value: string) {
  return /^07[789]\d{7}$/.test(jordanPhone(value));
}
export function currency(slug?: string) {
  return isJordan(slug) ? "JOD" : "EGP";
}

// The field owns the +962 7 prefix. Store local digits for existing lookups.
export function jordanInput(value: string, full = false) {
  let digits = phoneDigits(value);
  if (full || digits.length > 9) {
    digits = digits.replace(/^(?:(?:00)?962|0)?7(?=\d{8}$)/, "");
  }
  if (digits.length > 8) return null;
  return digits ? "07" + digits : "";
}

export function jordanSuffix(local: string) {
  return local.slice(2).replace(/^(\d{4})(?=\d)/, "$1 ");
}
