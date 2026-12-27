import QRCode from "react-qr-code";
import { loyaltyScanValue } from "@/lib/business/loyalty-scan";

export function CutLogo({ compact=false, phone=false }:{compact?:boolean;phone?:boolean}) {
  if (phone) return <div dir="ltr" className={compact?"w-[60%] text-center":"mx-auto w-full text-center"}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/brands/luxurious-phone/icon.webp" alt="" className={compact?"mx-auto size-16":"mx-auto size-24"} style={{maskImage:"none",mixBlendMode:"screen"}}/>
    <div className="font-serif font-semibold leading-tight text-[#f6da99]" style={{fontSize:compact?"clamp(13px,3.65vw,19px)":"clamp(17px,5.6vw,26px)"}}>LUXURIOUS PHONE</div>
    <div className="mt-1 font-semibold tracking-[.38em] text-[#e5bd6b]" style={{fontSize:compact?9:12}}>EXPRESS<sup className="tracking-normal">®</sup></div>
    {!compact && <div className="mt-3 text-[9px] tracking-[.2em] text-[#fff1ce]">ACCESSORIES &amp; MAINTENANCE</div>}
  </div>;
  return <div className={compact?"w-[54%]":"mx-auto w-[74%] max-w-64"} style={{aspectRatio:"1.55",overflow:"hidden",maskImage:"radial-gradient(ellipse 75% 70%,black 67%,transparent 100%)"}}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/brands/cut-n-shave/logo.webp" alt="CUT N’ SHAVE – Gentlemen’s Barbershop" className="block w-full" style={{transform:"translateY(-17%)"}}/>
  </div>
}

export function CutRewards({at,reward,target,final,used,ready,arabic}:{
  at:number;reward:string;target:number;final:string;used?:boolean;ready?:boolean;arabic:boolean
}){
  return <div className="grid grid-cols-2 divide-x divide-[#584427] border-y border-[#644f2e] py-3 text-center text-[#fff5dd]">
    {[at,target].map((n,i)=><div className="min-w-0 px-2 [overflow-wrap:anywhere]" key={n}>
      <div className="text-[10px] font-bold uppercase tracking-[.17em] text-[#e9c881] rtl:tracking-normal">
        {arabic?"الختم":"Stamp"} {String(n).padStart(2,"0")}
        {!i && (used? (arabic?" · استُخدم":" · Used"):ready?(arabic?" · متاح":" · Ready"):"")}
      </div>
      <div className="mt-1 font-serif text-[17px] leading-tight"><bdi>{i?final:reward}</bdi></div>
    </div>)}
  </div>
}

export function CutMember({name,number,token,open,arabic}:{name:string;number:string;token:string;open:()=>void;arabic:boolean}){
  return <div className="flex items-center justify-between gap-3 py-1">
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-[#dfbc76] rtl:tracking-normal">{arabic?"العضو":"Member"}</p>
      <h1 className="my-1 break-words font-serif text-2xl leading-tight text-[#fff3d9]"><bdi>{name}</bdi></h1>
      <bdi className="text-xs tracking-wider text-[#d9c4a3]">{number}</bdi>
      <p className="mt-3 text-xs text-[#d9c4a3]">{arabic?"الياسمين · عمّان":"Al Yasmeen · Amman"}</p>
    </div>
    <button type="button" aria-label={arabic?"تكبير رمز العضوية":"Enlarge membership QR"} onClick={open} className="shrink-0 rounded-xl bg-[#fff6de] p-3 ring-1 ring-[#d3a65b]">
      <QRCode value={loyaltyScanValue(token)} size={102} level="M" bgColor="#fff6de" fgColor="#050505"/>
    </button>
  </div>
}
