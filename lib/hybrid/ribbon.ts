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
    ${gold ? goldEdges() : ""}
    <path d="M0 12H1125M0 357H1125" stroke="${thread}" stroke-width="2" opacity=".65"/>
    ${gold ? `<g fill="none" stroke="#FFDC91" stroke-width="3" stroke-linejoin="round">
      <path d="M431 66H507M618 66H694"/>
      <path d="M527 60L542 45H583L598 60L562.5 93Z M527 60H598 M542 45L552 60L562.5 45L573 60L583 45 M552 60L562.5 93L573 60"/>
    </g>${goldLight()}` : ""}
  </svg>`;
}


export const champagnePaper = "#F2CC78";
export const champagneSilk = "linear-gradient(118deg,#D7A449 0%,#F9D98E 20%,#FFF1C1 33%,#F2CC78 52%,#E6B85D 72%,#FFE8A7 94%)";

function goldEdges() {
  return `<defs>
    <linearGradient id="foil" x2="100%" y2="18%">
      <stop stop-color="#D29939"/><stop offset=".2" stop-color="#FFE09B"/>
      <stop offset=".31" stop-color="#FFFADE"/><stop offset=".49" stop-color="#EDBE59"/>
      <stop offset=".74" stop-color="#FFF0B8"/><stop offset="1" stop-color="#D6A046"/>
    </linearGradient>
  </defs>
  <path fill="url(#foil)" d="M0 0H1125V48Q870 -3 562 21Q223 48 0 9Z M0 321Q255 372 562 348Q902 321 1125 360V369H0Z"/> `;
}

function goldLight(){
  const stars=[[68,86,16],[155,156,9],[1020,100,19],[953,56,9],[1076,263,11],[53,260,12],[593,47,12],[936,293,7],[211,83,6]];
  return `<defs><radialGradient id="glint"><stop stop-color="#FFD67A" stop-opacity=".5"/><stop offset="1" stop-color="#FFD67A" stop-opacity="0"/></radialGradient></defs>`+
    stars.map(([x,y,r])=>`<g transform="translate(${x} ${y}) scale(${r/20})"><circle r="47" fill="url(#glint)"/><path d="M0 -24Q2 -2 17 0Q2 2 0 24Q-2 2 -17 0Q-2 -2 0 -24" fill="#FFF7CE"/></g>`).join("");
}
