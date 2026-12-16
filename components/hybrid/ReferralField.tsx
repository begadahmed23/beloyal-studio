"use client";

import { useId, useRef, useState } from "react";
import { Clipboard, X } from "lucide-react";
import { referralTarget } from "@/lib/hybrid/referral";

export function ReferralField({value,onChange,staff=false,arabic=false,disabled=false}:{
  value:string; onChange:(value:string)=>void; staff?:boolean; arabic?:boolean; disabled?:boolean;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [hint,setHint] = useState("");
  const invalid = !!value && !referralTarget(value,staff);
  const error = staff ? "Enter an 8-character code or Egyptian mobile number."
    : arabic ? "اكتبي كود الدعوة المكوّن من ٨ أرقام وحروف من A إلى F أو امسحيه." : "Use 8 characters (0–9 or A–F), or clear this field.";
  function update(raw:string) {
    setHint("");
    const normalized=referralTarget(raw,staff);
    const next=normalized ? normalized.replace(/^BL-/,"") : raw.length>100 ? "…" : raw.trim();
    field.current?.setCustomValidity(next && !normalized ? error : "");
    onChange(next);
  }
  async function paste(){
    const input=field.current;
    if(!input)return;
    const before=input.value;
    try {
      const text=await navigator.clipboard.readText();
      if(!input.isConnected || input.disabled || input.value!==before)return;
      if(!text.trim())throw new Error();
      update(text);
    } catch {
      input.focus();
      input.select();
      setHint(arabic?"الصقي الكود مباشرة في الخانة.":"Paste directly into the field.");
    }
  }
  return <div className="club-referral">
    <label htmlFor={id}>{staff?"Friend’s code or phone":arabic?"كود دعوة صديق (اختياري)":"Friend’s referral code (optional)"}</label>
    <div>
      <input ref={field} id={id} dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false}
        placeholder={staff?"A1B2C3D4 or 01…":"A1B2C3D4"} disabled={disabled} value={value}
        aria-invalid={invalid} aria-describedby={id+"-message"}
        onChange={e=>update(e.target.value)}
        onPaste={e=>{e.preventDefault();update(e.clipboardData.getData("text/plain"));}}/>
      {value && <button type="button" disabled={disabled} aria-label={arabic?"مسح":"Clear referral"} onClick={()=>{update("");field.current?.focus()}}><X size={16}/></button>}
      <button type="button" disabled={disabled} onClick={paste}><Clipboard size={15}/>{arabic?"لصق":"Paste"}</button>
    </div>
    <p id={id+"-message"} aria-live="polite">{hint || (invalid ? error : "")}</p>
  </div>
}
