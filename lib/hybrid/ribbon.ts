// Shared by the signed Apple strip and the Studio preview.
export function ribbon(gold:boolean,total=0,used=0) {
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
    </g>${goldVisits(total,used)}` : ""}
  </svg>`;
}

// Render the same attendance marks in Wallet and the member preview.
function goldVisits(total:number,used:number) {
  const rows=total>12?2:1;
  const columns=Math.ceil(total/rows);
  const pitch=Math.min(120,920/columns);
  const radius=Math.min(rows===2?30:39,pitch*.39);
  const marks=Array.from({length:total},(_,i)=>{
    const row=Math.floor(i/columns);
    const n=Math.min(columns,total-row*columns);
    const x=562.5+(i%columns-(n-1)/2)*pitch;
    const y=rows===2?218+row*74:260;
    return `<g transform="translate(${x} ${y}) scale(${radius/36})">
      ${i<used ? `<circle r="36" fill="url(#foil)"/><circle r="30" fill="none" stroke="#95621D" stroke-opacity=".6" stroke-width="2"/>
        <path d="M-15 0L-4 11L16 -11" fill="none" stroke="#103A2D" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
      : '<circle r="34" fill="#0A3128" stroke="#E9CD91" stroke-width="3" stroke-opacity=".68"/>'}
    </g>`;
  }).join("");
  const shine=[[68,86,19],[155,156,10],[1020,100,24],[953,56,9],[1076,263,12],[41,277,12],[593,47,12]].map(([x,y,r])=>
    `<g transform="translate(${x} ${y}) scale(${r/20})"><circle r="47" fill="url(#glint)"/><path d="M0 -24Q2 -2 17 0Q2 2 0 24Q-2 2 -17 0Q-2 -2 0 -24" fill="#FFF7CE"/></g>`).join("");
  return `<defs>
    <linearGradient id="foil" x2="100%" y2="65%"><stop stop-color="#BF8436"/><stop offset=".26" stop-color="#FFE19A"/><stop offset=".44" stop-color="#FFF8DA"/><stop offset=".69" stop-color="#EDB951"/><stop offset="1" stop-color="#FFE7AD"/></linearGradient>
    <radialGradient id="glint"><stop stop-color="#FFD67A" stop-opacity=".48"/><stop offset="1" stop-color="#FFD67A" stop-opacity="0"/></radialGradient>
  </defs>${shine}${marks}`;
}
