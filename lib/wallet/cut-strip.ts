import sharp from "sharp";
import path from "node:path";
import { scissorsArtwork } from "../business/black-gold";
import { validBadge } from "../business/milestone";

const fontfile = path.join(process.cwd(),"lib/wallet/fonts/DejaVuSans.ttf");
export async function cutHeader() {
  return sharp({text:{
    text:'<span foreground="#F1CE83" letter_spacing="5100">CUT N’ SHAVE</span>',
    font:"DejaVu Sans Bold 66",fontfile,rgba:true
  }}).resize(444,138,{fit:"contain",background:"#00000000"}).png().toBuffer();
}

export async function cutStrip(stamps:number, label:string, used:boolean) {
  if (!validBadge(label)) throw new Error("Invalid reward label");
  const gift = '<path d="M-27 -5h54v33h-54zM-31 -17h62v12h-62zM0 -17v45M0 -17c-37 1-21-32-7-15zM0 -17c37 1 21-32 7-15z"/>';
  // Keep the marks inside Wallet's crop, even when the strap extends off screen.
  const marks = Array.from({length:10},(_,i)=>{
    const x = 562 + (i%5-2)*162, y = i<5 ? 110 : 259;
    const earned = i<stamps, reward = i===4 || i===9;
    const ink = earned ? "#171108" : "#f2d491";
    const symbol = i===4 && used ? '<path d="M-26 0l17 17 35-37"/>' :
      i===9 || (i===4 && label==="🎁") ? gift : "";
    return `<g transform="translate(${x} ${y})">
      <circle r="58" fill="${earned?"url(#gold)":"#100f0d"}" stroke="${reward||earned?"#ffdf95":"#957747"}" stroke-width="3"/>
      ${reward?'<circle r="65" stroke="#ebc574" stroke-width="2" fill="none"/>':""}
      ${reward?`<g stroke="${ink}" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">${symbol}</g>`:
        `<g transform="scale(3.2) translate(-12 -12)">${scissorsArtwork(ink)}</g>`}
    </g>`;
  }).join("");
  const band = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369">
    <defs>
      <linearGradient id="gold" x2=".7" y2="1"><stop stop-color="#fff0bc"/><stop offset="1" stop-color="#d3a044"/></linearGradient>
      <linearGradient id="strap" x2="0" y2="1"><stop stop-color="#30291d"/><stop offset=".45" stop-color="#1b1813"/><stop offset="1" stop-color="#100e0b"/></linearGradient>
    </defs>
    <rect width="1125" height="369" fill="#050505"/>
    <rect x="-4" y="14" width="1133" height="341" fill="url(#strap)" stroke="url(#gold)" stroke-width="5"/>
    <path d="M0 29H1125 M0 340H1125" stroke="#bd9757" stroke-width="2" stroke-dasharray="7 8"/>
    ${marks}</svg>`));
  if (!used && label!=="🎁") {
    const ink = stamps>=5 ? "#171108" : "#f2d491";
    const input = await sharp({text:{text:`<span foreground="${ink}">${label}</span>`,
      font:"DejaVu Sans Bold 60",fontfile,rgba:true}})
      .resize(98,40,{fit:"contain",background:"#00000000"}).png().toBuffer();
    band.composite([{input,left:837,top:90}]);
  }
  return band.png().toBuffer();
}
