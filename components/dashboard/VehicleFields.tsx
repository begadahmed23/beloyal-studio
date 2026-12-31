"use client";
import {useState} from "react";

export type Vehicle = {model:string;plate:string};

export default function VehicleFields({id,initial,arabic,onDirty,disabled}:{
  id:string;initial?:Vehicle|null;arabic:boolean;onDirty?:(value:boolean)=>void;disabled:boolean;
}) {
  const [saved,setSaved]=useState(initial??{model:"",plate:""});
  const [draft,setDraft]=useState(saved);
  const [status,setStatus]=useState<"idle"|"saving"|"saved"|"failed">("idle");
  const dirty=draft.model!==saved.model || draft.plate!==saved.plate;
  const copy=(en:string,ar:string)=>arabic?ar:en;
  async function save(){
    setStatus("saving");
    try{
      const res=await fetch("/api/loyalty/points",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"vehicle",customerId:id,...draft})});
      if(!res.ok)throw new Error();
      const next:Vehicle=await res.json();
      setSaved(next);setDraft(next);setStatus("saved");onDirty?.(false);
    }catch{setStatus("failed");}
  }
  return <fieldset disabled={disabled || status==="saving"} className="grid min-w-0 grid-cols-2 gap-2 text-sm">
    {(["model","plate"] as const).map(key=><label key={key}>
      {key==="model"?copy("Car model","موديل العربية"):copy("License plate","رقم اللوحة")}
      <input dir="auto" className="mt-1 min-h-11 w-full rounded-xl border bg-background px-3 text-base" maxLength={key==="model"?80:32} value={draft[key]} onChange={e=>{
        const next={...draft,[key]:e.target.value};
        setDraft(next);setStatus("idle");onDirty?.(next.model!==saved.model || next.plate!==saved.plate);
      }}/>
    </label>)}
    {dirty && <button type="button" onClick={save} className="col-span-2 min-h-11 rounded-xl bg-primary font-semibold text-primary-foreground hover:brightness-95">{copy("Save vehicle","حفظ بيانات العربية")}</button>}
    {status==="failed" && <p role="alert" className="col-span-2">{copy("Could not save. Try again.","تعذر الحفظ، حاول تاني.")}</p>}
    {status==="saved" && <p role="status" className="col-span-2">{copy("Vehicle saved","تم حفظ بيانات العربية")}</p>}
  </fieldset>;
}
