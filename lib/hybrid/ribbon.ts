// Shared by the signed Apple strip and the Studio preview.
export function ribbon(gold:boolean) {
  const stops = gold
    ? ["#072B22","#194B3A","#0C352B","#184937","#07291F"]
    : ["#153B32","#295448","#163E34","#285144","#12372E"];
  const thread = gold ? "#FFD788" : "#ECD6A3";
  const waves = Array.from({length:23},(_,i)=>
    `<path d="M-20 ${80+i*10} C140 ${120+i*8} 100 ${-75+i*2} 412 -14"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369" viewBox="0 0 1125 369">
    <defs><linearGradient id="silk" x2="100%" y2="30%">${stops.map((s,i)=>`<stop offset="${i*25}%" stop-color="${s}"/>`).join("")}</linearGradient></defs>
    <rect width="1125" height="369" fill="url(#silk)"/>
    <g fill="none" stroke="${thread}" stroke-width="1.5" opacity=".34">${waves}<g transform="translate(1125 0) scale(-1 1)">${waves}</g></g>
    <path d="M0 12H1125M0 357H1125" stroke="${thread}" stroke-width="2" opacity=".65"/>
    ${gold ? `<g fill="none" stroke="#FFDC91" stroke-width="3" stroke-linejoin="round">
      <path d="M431 66H507M618 66H694"/>
      <path d="M527 60L542 45H583L598 60L562.5 93Z M527 60H598 M542 45L552 60L562.5 45L573 60L583 45 M552 60L562.5 93L573 60"/>
    </g>` : ""}
  </svg>`;
}
