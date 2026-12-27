"use client";

import { useState, type ComponentProps } from "react";

type Props = Omit<ComponentProps<"input">, "type" | "onChange" | "value"> & {
  value: string;
  onValue: (value: string) => void;
};

function normalize(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).replace(/[٫,]/g, ".");
}

// Text inputs preserve intermediate drafts and cannot be stepped by scrolling.
export function NumericInput({ value, onValue, min, max, step, ...props }: Props) {
  const decimal = step === "0.01" || step === "any";
  return <input {...props} type="text" dir="ltr" inputMode={decimal ? "decimal" : "numeric"}
    value={value} onChange={e => onValue(normalize(e.target.value))}
    ref={node => {
      if (!node) return;
      const format = step === "any" ? /^(?:[0-9]+\.?[0-9]*|\.[0-9]+)$/ :
        decimal ? /^(?:[0-9]+\.?[0-9]{0,2}|\.[0-9]{1,2})$/ : /^[0-9]+$/;
      const n = Number(value);
      node.setCustomValidity(!value ? "" :
        !format.test(value) || !Number.isFinite(n) ? (decimal ? "Enter a valid amount." : "Enter a whole number.") :
        min != null && n < Number(min) ? "Minimum: " + min :
        max != null && n > Number(max) ? "Maximum: " + max : "");
    }} />;
}

// Numeric models keep the last valid number while the field is being edited.
export function NumberDraft({value, onValue, ...props}: Omit<Props, "value" | "onValue"> & {
  value: number;
  onValue: (value: number) => void;
}) {
  const [draft, setDraft] = useState<{text: string; model: number}>();
  return <NumericInput {...props} required value={draft?.model === value ? draft.text : String(value)}
    onValue={text => {
      const n = Number(text);
      const valid = /^(?:[0-9]+\.?[0-9]*|\.[0-9]+)$/.test(text) && Number.isFinite(n) &&
        (props.step === "any" || Number.isInteger(n)) &&
        (props.min == null || n >= Number(props.min)) && (props.max == null || n <= Number(props.max));
      setDraft({text, model: valid ? n : value});
      if (valid) onValue(n);
    }} />;
}
