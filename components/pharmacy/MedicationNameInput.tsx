"use client";

import { useEffect, useId, useState } from "react";
import { medicationCatalogueName, medicationNameMaxLength } from "@/lib/pharmacy/catalogue-name";

export default function MedicationNameInput({ value, onChange, label, placeholder }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
}) {
  const listId = useId();
  const [focused, setFocused] = useState(false);
  const [editing, setEditing] = useState(false);
  const [composing, setComposing] = useState(false);
  const [result, setResult] = useState<{ value: string; names: string[] }>();
  const [active, setActive] = useState(-1);
  const names = focused && editing && !composing && result?.value === value ? result.names : [];

  useEffect(() => {
    if (!focused || !editing || composing || !medicationCatalogueName(value) || value.trim().length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/pharmacy/catalogue", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: value }), signal: controller.signal,
        });
        if (!response.ok) return;
        const { names } = await response.json() as { names: string[] };
        if (!controller.signal.aborted) setResult({ value, names: names.filter(name => name !== value) });
      } catch {
        // Free-text entry stays available if suggestions are unavailable.
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [focused, editing, composing, value]);

  function choose(name: string) {
    setEditing(false);
    setActive(-1);
    onChange(name);
  }

  return <div className="relative min-w-28 flex-1">
    <input dir="auto" required maxLength={medicationNameMaxLength} value={value}
      role="combobox" autoComplete="off" aria-label={label} aria-autocomplete="list"
      aria-expanded={names.length > 0} aria-controls={names.length ? listId : undefined}
      aria-activedescendant={names[active] ? `${listId}-${active}` : undefined}
      onFocus={() => setFocused(true)}
      onBlur={() => { setFocused(false); setActive(-1); }}
      onCompositionStart={() => setComposing(true)}
      onCompositionEnd={() => setComposing(false)}
      onChange={event => { setEditing(true); setActive(-1); onChange(event.target.value); }}
      onKeyDown={event => {
        if (!names.length || event.nativeEvent.isComposing) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setActive(index => event.key === "ArrowDown" ? (index + 1) % names.length : (index <= 0 ? names.length - 1 : index - 1));
        } else if (event.key === "Enter" && names[active]) {
          event.preventDefault();
          choose(names[active]);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          setEditing(false);
          setActive(-1);
        }
      }}
      className="min-h-10 w-full rounded-lg border border-input px-2 text-base" placeholder={placeholder} />
    {names.length > 0 && <ul id={listId} role="listbox" aria-label={label}
      className="absolute inset-x-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-lg">
      {names.map((name, index) => <li key={name} id={`${listId}-${index}`} role="option" aria-selected={active === index}
        dir="auto" onMouseDown={event => event.preventDefault()} onClick={() => choose(name)}
        className="min-h-10 cursor-pointer break-words px-2 py-2 text-sm hover:bg-muted aria-selected:bg-muted">{name}</li>)}
    </ul>}
  </div>;
}
