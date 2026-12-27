import { phoneDigits } from "./phone-digits";

export function isJordan(slug?: string) {
  return slug === "cut-n-shave";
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
