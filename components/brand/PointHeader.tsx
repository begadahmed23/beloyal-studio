import Image from "next/image";

export default function PointHeader({balance,label}:{balance?:string;label?:string}) {
  return <header dir="ltr" className="relative overflow-hidden border-b-2 border-[#ffce08] bg-[#090a0b] px-6 py-6 text-white"
    style={{backgroundImage:"linear-gradient(116deg,#08090a 38%,#202226 38.2%,#111215 63%,#292b2e 63.2%,#101113 64%,#090a0b 92%)"}}>
    <div className={balance===undefined?"flex flex-col items-center gap-4":"flex items-center justify-between gap-4"}>
      <Image priority src="/brands/point/logo.webp" alt="POINT" width={300} height={179} className={balance===undefined?"h-auto w-36":"h-auto w-[37%] max-w-32"}/>
      {balance===undefined?<span className="text-[10px] font-semibold tracking-[.32em] text-[#ffce08]">CAR SERVICE</span>:
        <div className="min-w-0 text-right">
          <div dir="auto" className="text-xs font-medium text-zinc-200">{label}</div>
          <strong className="block wrap-anywhere text-3xl tracking-tight text-[#ffce08] tabular-nums">{balance}</strong>
        </div>}
    </div>
  </header>;
}
