export const passwordLength = { minPasswordLength: 12, maxPasswordLength: 128 };

export const passwordRequirements =
  `Use ${passwordLength.minPasswordLength}–${passwordLength.maxPasswordLength} characters with an uppercase letter, a lowercase letter, and a number.`;

export function isStrongPassword(value: string) {
  return (
    value.length >= passwordLength.minPasswordLength &&
    value.length <= passwordLength.maxPasswordLength &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[0-9]/.test(value)
  );
}
