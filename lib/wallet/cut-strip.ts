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
  // Wallet crops both edges on taller screens. Keep the grid centered
  // inside the middle 76% of the strip, including the two outer rings.
  return sharp(marks).resize(1000,328).extend({
    top:20,bottom:21,left:62,right:63,background:"#050505"
  }).png().toBuffer();
}
