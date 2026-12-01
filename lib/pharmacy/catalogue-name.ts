export const medicationNameMaxLength = 120;

export function normalizeMedicationName(value: string) {
  return value.normalize("NFC").trim().replace(/\p{Zs}+/gu, " ");
}

export function medicationCatalogueName(value: string) {
  if (value.length > medicationNameMaxLength ||
    !/^[\p{L}\p{M}\p{N}\p{Zs}.,'’()+/%®™×–-]+$/u.test(value) ||
    !/[\p{L}\p{N}]/u.test(value)) return null;
  const name = normalizeMedicationName(value);
  const key = name.toLowerCase().normalize("NFC");
  if (key.length > medicationNameMaxLength) return null;
  return { key, name };
}
