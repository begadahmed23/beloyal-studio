// Shared by the signed Apple strip and the Studio preview.
export function ribbon(gold:boolean) {
  if(gold) return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1125" height="369">
    <defs>
      <linearGradient id="satin" x1="0" y1=".2" x2="1" y2=".5">
        <stop stop-color="#DCA747"/><stop offset=".14" stop-color="#FFF2C2"/>
        <stop offset=".28" stop-color="#EFC367"/><stop offset=".52" stop-color="#FFE6A5"/>
        <stop offset=".64" stop-color="#FFF4CE"/><stop offset=".81" stop-color="#F1C665"/>
        <stop offset="1" stop-color="#FFE8A1"/>
      </linearGradient>
      <linearGradient id="blend" x2="0" y2="1">
        <stop stop-color="${champagnePaper}"/><stop offset=".28" stop-color="${champagnePaper}" stop-opacity="0"/>
        <stop offset=".72" stop-color="${champagnePaper}" stop-opacity="0"/><stop offset="1" stop-color="${champagnePaper}"/>
      </linearGradient>
      <g id="sprig">
        <path d="M-8 331Q160 275 161 92M99 253Q134 209 194 202M139 193Q146 143 117 115" fill="none" stroke="#46634A" stroke-width="3"/>
        <path d="M70 279Q80 218 51 183Q37 237 70 279M105 247Q164 251 191 205Q148 207 105 247M153 144Q191 109 171 55Q145 84 153 144M140 180Q103 159 104 94Q142 123 140 180M32 312Q88 328 127 292Q79 281 32 312" fill="#476244"/>
      </g>
      <path id="glow" fill="#FFFFEF" d="M0 -24Q2 -2 18 0Q2 2 0 24Q-2 2 -18 0Q-2 -2 0 -24Z"/>
    </defs>
    <rect width="1125" height="369" fill="url(#satin)"/>
    <rect width="1125" height="369" fill="url(#blend)"/>
    <g opacity=".7"><use xlink:href="#sprig"/><use xlink:href="#sprig" transform="translate(1125 369) rotate(180)"/></g>
    <use xlink:href="#glow" transform="translate(210 113)"/><use xlink:href="#glow" transform="translate(927 262)"/>
    <use xlink:href="#glow" transform="translate(191 141) scale(.45)"/><use xlink:href="#glow" transform="translate(946 235) scale(.45)"/>
    <path stroke="#8C672D" stroke-width="2" d="M431 159H535M590 159H694"/>
    <path fill="#375740" d="M562 142Q564 157 578 159Q564 161 562 176Q560 161 546 159Q560 157 562 142"/>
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


export const champagnePaper = "#F3CB73";
export const champagneSilk = "linear-gradient(118deg,#D7A449 0%,#F9D98E 20%,#FFF1C1 33%,#F3CB73 52%,#E6B85D 72%,#FFE8A7 94%)";
