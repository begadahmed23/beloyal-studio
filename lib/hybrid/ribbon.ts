// Shared by the signed Apple strip and the Studio preview.
export function ribbon(gold:boolean) {
  if(gold) return `<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369">
    <rect width="1125" height="369" fill="#163F34"/>
    <path fill="#EED39B" d="M562 120Q564 137 580 139Q564 141 562 158Q560 141 544 139Q560 137 562 120Z"/>
    <path stroke="#DABF89" opacity=".55" stroke-width="2" d="M428 139H524M600 139H696"/>
  </svg>`;
  const stops = ["#153B32","#295448","#163E34","#285144","#12372E"];
  const thread = "#ECD6A3";
  const waves = Array.from({length:23},(_,i)=>
    `<path d="M-20 ${80+i*10} C140 ${120+i*8} 100 ${-75+i*2} 412 -14"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369" viewBox="0 0 1125 369">
    <defs><linearGradient id="silk" x2="100%" y2="30%">${stops.map((s,i)=>`<stop offset="${i*25}%" stop-color="${s}"/>`).join("")}</linearGradient></defs>
    <rect width="1125" height="369" fill="url(#silk)"/>
    <g fill="none" stroke="${thread}" stroke-width="1.5" opacity=".34">${waves}<g transform="translate(1125 0) scale(-1 1)">${waves}</g></g>
    <path d="M0 12H1125M0 357H1125" stroke="${thread}" stroke-width="2" opacity=".65"/>
  </svg>`;
}


export const champagnePaper = "#F2CC78";
export const champagneSilk = "linear-gradient(118deg,#D7A449 0%,#F9D98E 20%,#FFF1C1 33%,#F2CC78 52%,#E6B85D 72%,#FFE8A7 94%)";
