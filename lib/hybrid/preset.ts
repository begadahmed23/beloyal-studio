// Only used at creation. Renaming a business must never overwrite saved rules.
export function matchesOjaPreset(type: string, mode: string, name: string) {
  return (
    type === "PILATES" &&
    mode === "HYBRID" &&
    /^oja(?:\s+pilates)?$/i.test(name.trim())
  );
}
