import Image from "next/image";

export default function PointHeader({balance,label}:{balance?:string;label?:string}) {
  return <header className="border-b border-white/10 bg-[#090a0b] text-white">
    <div className="flex items-center justify-between gap-3 px-5 py-3">
      <span dir="ltr" className="text-[11px] font-semibold tracking-[.18em] text-zinc-300">CAR SERVICE</span>
      {balance!==undefined && <div className="min-w-0 text-end">
        <div className="text-xs font-medium text-zinc-300">{label}</div>
        <strong className="block wrap-anywhere text-2xl leading-tight tabular-nums">{balance}</strong>
      </div>}
    </div>
    <Image priority unoptimized src="/brands/point/strip.png" alt="POINT" width={1125} height={369} className="block h-auto w-full"/>
  </header>;
}
