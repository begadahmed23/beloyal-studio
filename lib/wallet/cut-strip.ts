import sharp from "sharp";
import path from "node:path";
import { milestoneStrip } from "../business/milestone";

export async function cutStrip(stamps:number, label:string, used:boolean) {
  // Use bundled type for consistent numbers even on hosts without system fonts.
  const layers:Parameters<ReturnType<typeof sharp>["composite"]>[0] = [];
  const svg = milestoneStrip(stamps,10,5,label,used,(value,x,y,ink)=>{
    const badge = value === label;
    const width = badge ? 110 : 64, height = badge ? 40 : 51;
    layers.push({
      input:{text:{text:'<span foreground="'+ink+'">'+value+'</span>',
        font:"DejaVu Sans Bold 60",fontfile:path.join(process.cwd(),"lib/wallet/fonts/DejaVuSans.ttf"),
        rgba:true,width,height,align:"centre"}},
      left:Math.round(x-width/2),top:Math.round(y-height/2)
    });
  });
  const marks = await sharp(Buffer.from(svg)).composite(layers).png().toBuffer();
  const pole = await sharp(path.join(process.cwd(),"public/brands/cut-n-shave/logo.webp"))
    .extract({left:353,top:181,width:254,height:321}).resize(238,300).composite([{
      input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="238" height="300">
        <defs><radialGradient id="fade"><stop offset=".79" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient></defs>
        <ellipse cx="119" cy="150" rx="119" ry="150" fill="url(#fade)"/>
      </svg>`),blend:"dest-in"
    }]).png().toBuffer();
  const artwork = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369">
    <defs><radialGradient id="halo"><stop stop-color="#543716"/><stop offset="1" stop-color="#050505"/></radialGradient></defs>
    <rect width="1125" height="369" fill="#050505"/>
    <ellipse cx="152" cy="184" rx="160" ry="182" fill="url(#halo)"/>
    <path d="M40 7H1085M40 362H1085M300 53V316" stroke="#876631" stroke-width="2"/>
  </svg>`);
  return sharp(artwork).composite([
    {input:pole,left:33,top:34,blend:"lighten"},
    {input:await sharp(marks).extract({left:130,top:25,width:865,height:319}).resize(776,286).png().toBuffer(),left:322,top:41}
  ]).png().toBuffer();
}
