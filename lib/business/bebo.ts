export function isBebo(cafe: { businessType: string; slug: string }) {
  return cafe.businessType === "BARBERSHOP" && ["bebo", "bebo-barbershop", "bebo-barber-shop"].includes(cafe.slug);
}

import { scissorsArtwork } from "./black-gold";

export function beboStrip(stamps: number, target: number) {
  const count = Math.max(1, Math.min(12, target));
  const filled = Math.floor(stamps / Math.max(1,target) * count);
  const r = Math.min(24, 136 / count);
  const marks = Array.from({length:count}, (_,i) => {
    const x = 187.5 + (i - (count-1)/2) * Math.min(78, 305/count);
    const earned = i < filled;
    return `<g transform="translate(${x} 61.5)">
      <circle r="${r}" fill="${earned ? '#fff' : '#19191b'}" stroke="${earned ? '#fff':'#77777a'}" stroke-width="1"/>
      <g transform="scale(${r/22}) translate(-12 -12)">${earned ? '<path d="M4 12l5 5L20 6" fill="none" stroke="#121214" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' : scissorsArtwork('#f3f3f4')}</g>
    </g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369" viewBox="0 0 375 123">
    <defs><linearGradient id="ink" x2="1" y2=".4"><stop stop-color="#080809"/><stop offset=".48" stop-color="#303033"/><stop offset="1" stop-color="#09090a"/></linearGradient></defs>
    <rect width="375" height="123" fill="url(#ink)"/>
    <path d="M22 18h151m29 0h151M22 105h151m29 0h151" stroke="#89898d" stroke-width=".55"/>
    <path d="M187.5 14l4 4-4 4-4-4zM187.5 101l4 4-4 4-4-4z" fill="#ececee"/>
    ${marks}</svg>`;
}
