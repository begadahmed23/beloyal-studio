export function phoneDigits(value: string) {
  return value
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/\D/g, "");
}

// Normalize common Egyptian contact formats including WhatsApp copy/paste.
export function egyptianPhone(value: string) {
  const digits = phoneDigits(value);
  return digits.replace(/^(?:0020|20)0?(?=1\d{9}$)/, "0");
}

export function phoneSearch(value: string) {
  const text = value.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  if (!/^\+?[\d٠-٩۰-۹\s().‐‑–—-]+$/.test(text)) return "";
  const digits = egyptianPhone(text);
  if (/^(?:\+|00)/.test(text)) return digits.replace(/^(?:0020|20)0?(?=1\d{2,9}$)/, "0");
  return digits;
}

// Normalize a complete pasted phone before the browser applies maxLength.
// Leave short fragments to native cursor/selection handling.
export function egyptianPhonePaste(raw: string) {
  const digits = egyptianPhone(raw);
  if (digits.length < 11) return undefined;
  return /^01\d{9}$/.test(digits) ? digits : null;
}

export function pasteEgyptianMobile(setPhone: (value: string) => void, setError: (error: string) => void, arabic: boolean) {
  return (event: { clipboardData: DataTransfer; preventDefault(): void }) => {
    const next = egyptianPhonePaste(event.clipboardData.getData("text"));
    if (next === undefined) return;
    event.preventDefault();
    setPhone(next ?? "");
    setError(next ? "" : arabic ? "اكتب رقم موبايل من ١١ رقم يبدأ بـ 01." : "Enter 11 digits starting with 01.");
  };
}
