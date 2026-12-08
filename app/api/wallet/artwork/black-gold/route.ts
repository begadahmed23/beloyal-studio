import { renderWalidStrip } from "@/lib/wallet/walid-artwork";
import { renderLouranStrip } from "@/lib/wallet/louran-artwork";
import sharp from "sharp";
import { BLACK_GOLD_COLORS, scissorsArtwork } from "@/lib/business/black-gold";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const target = Number(query.get("target"));
  const stamps = Number(query.get("stamps"));
  if (!Number.isInteger(target) || target < 1 || target > 99 ||
      !Number.isInteger(stamps) || stamps < 0 || stamps > target) {
    return new Response(null, { status: 400 });
  }
  if (query.get("edition") === "walid") {
    const image = await renderWalidStrip(stamps, target);
    return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
  }
  if (query.get("edition") === "louran") {
    const image = await renderLouranStrip(stamps, target, "google");
    return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
  }
  const [gold, , background] = BLACK_GOLD_COLORS;
  const count = Math.min(target, 12);
  const earned = Math.floor(stamps / target * count);
  const grid = Array.from({ length: count }, (_, i) => {
    const x = 450 + (i - (count - 1) / 2) * Math.min(100, 720 / count);
    const filled = i < earned;
    return `<circle cx="${x}" cy="150" r="26" fill="${filled ? gold : background}" stroke="${gold}"/><g transform="translate(${x - 18} 132) scale(1.5)">${scissorsArtwork(filled ? background : gold)}</g>`;
  }).join("");
  const image = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><rect width="900" height="300" fill="${background}"/><path d="M40 28H860M40 272H860" stroke="${gold}" opacity=".45"/>${grid}</svg>`)).png().toBuffer();
  return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
}
