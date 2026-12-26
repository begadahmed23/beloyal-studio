import sharp from "sharp";
import { joStrip } from "@/lib/business/jo";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const target = Number(query.get("target"));
  const stamps = Number(query.get("stamps"));
  if (!Number.isInteger(target) || target < 1 || target > 99 ||
      !Number.isInteger(stamps) || stamps < 0 || stamps > target) {
    return new Response(null, {status:400});
  }
  const image = await sharp(Buffer.from(joStrip(stamps,target)))
    .resize(1000,400,{fit:"contain",background:"#0a1029"}).png().toBuffer();
  return new Response(new Uint8Array(image), {headers:{"Content-Type":"image/png","Cache-Control":"public, max-age=86400"}});
}
