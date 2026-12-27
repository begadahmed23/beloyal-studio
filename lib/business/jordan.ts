import { phoneDigits } from "./phone-digits";

export function isJordan(slug?: string) {
  return slug === "cut-n-shave" || slug === "luxurious-phone";
}
export function jordanPhone(value: string) {
  const digits = phoneDigits(value).replace(/^(?:00)?962(?=7)/, "0");
  return /^7\d{8}$/.test(digits) ? "0" + digits : digits;
}
export function validJordanPhone(value: string) {
  return /^07[1-9]\d{7}$/.test(jordanPhone(value));
}
export function currency(slug?: string) {
  return isJordan(slug) ? "JOD" : "EGP";
}

// Store the local number without spaces, including its leading zero.
export function jordanInput(value: string) {
  const digits = jordanPhone(value);
  return digits.length <= 10 ? digits : null;
}

export function formatJordanPhone(local: string) {
  return [local.slice(0,3),local.slice(3,6),local.slice(6)].filter(Boolean).join(" ");
}
