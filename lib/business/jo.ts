import { scissorsArtwork } from "./black-gold";

export function isJo(cafe: {businessType: string; slug: string}) {
  return cafe.businessType === "BARBERSHOP" && ["jo-barbershop","jo-barber-shop","jo"].includes(cafe.slug);
}

export function joStrip(stamps: number, target: number) {
  const count = Math.max(1,Math.min(12,target));
  const radius = Math.min(24,142/count);
  const marks = Array.from({length: count}, (_,i) => {
    const earned = i < Math.floor(stamps*count/Math.max(1,target));
    const x = 187.5 + (i-(count-1)/2)*Math.min(76,310/count);
    return `<g transform="translate(${x} 61.5)">
      <circle r="${radius}" fill="${earned?'#ffb16d':'#141d3b'}" stroke="${earned?'#ffdaaf':'#8997b5'}" stroke-width="1.3"/>
      <g transform="scale(${radius/22}) translate(-12 -12)">${scissorsArtwork(earned?'#101632':'#e1e9f6')}</g></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369" viewBox="0 0 375 123">
    <defs><linearGradient id="night" x2="1" y2=".7"><stop stop-color="#0a1029"/><stop offset=".5" stop-color="#233058"/><stop offset="1" stop-color="#0a1029"/></linearGradient></defs>
    <rect width="375" height="123" fill="url(#night)"/>
    <path d="M24 16H174M201 16H351M24 107H174M201 107H351" stroke="#cb8356" stroke-width=".8"/>
    <path d="M187.5 9l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM187.5 100l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffb16d"/>${marks}</svg>`;
}
