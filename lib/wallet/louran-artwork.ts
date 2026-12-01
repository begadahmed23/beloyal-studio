import path from "node:path";
import sharp from "sharp";
import { BLACK_GOLD_COLORS, LOURAN_CREST_PATH, scissorsArtwork } from "../business/black-gold";

const crestFile = path.join(process.cwd(), "public", LOURAN_CREST_PATH);

export async function renderLouranCrest(width: number, height: number) {
  return sharp(crestFile).resize(width, height, {
    fit: "contain",
    background: "#00000000",
  }).png().toBuffer();
}

export async function renderLouranStrip(stamps: number, target: number, format: "apple" | "google") {
  const [gold, pale] = BLACK_GOLD_COLORS;
  const width = format === "apple" ? 1125 : 900;
  const height = format === "apple" ? 369 : 300;
  const count = Math.min(target, 12);
  const earned = Math.floor(stamps / target * count);
  const columns = count > 6 ? Math.ceil(count / 2) : count;
  const slots = Array.from({ length: count }, (_, i) => {
    const step = Math.min(61, 234 / columns);
    const x = 237 + (i % columns - (columns - 1) / 2) * step;
    const y = count > 6 ? (i < columns ? 35 : 86) : 61;
    const size = Math.min(23, step / 2 - 2);
    const filled = i < earned;
    return `<g transform="translate(${x} ${y})"><rect x="-${size}" y="-${size}" width="${size * 2}" height="${size * 2}" rx="7" fill="${filled ? "url(#metal)" : "#19130f"}" stroke="${filled ? pale : "#987242"}" stroke-width="1" transform="rotate(45) scale(.84)"/><g transform="translate(-10 -10) scale(.85)">${scissorsArtwork(filled ? "#21150d" : gold)}</g></g>`;
  }).join("");
  const lines = Array.from({ length: 15 }, (_, i) =>
    `<path d="M-${36 + i * 5} -20 Q${128 + i * 8} 17 ${123 + i * 11} 167"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 375 123" preserveAspectRatio="none">
  <defs>
    <linearGradient id="field"><stop stop-color="#492f1c"/><stop offset=".43" stop-color="#241911"/><stop offset="1" stop-color="#100e0c"/></linearGradient>
    <linearGradient id="metal" x2="0" y2="1"><stop stop-color="${pale}"/><stop offset="1" stop-color="#b47b34"/></linearGradient>
    <pattern id="grain" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4L4 0" stroke="#f1cb79" stroke-opacity=".09" stroke-width=".55"/></pattern>
  </defs>
  <rect width="375" height="123" fill="url(#field)"/><rect width="375" height="123" fill="url(#grain)"/>
  <g fill="none" stroke="#dfad63" stroke-opacity=".28" stroke-width=".55">${lines}<path d="M26 15H349M26 108H349M126 28V95"/></g>
  ${slots}
  </svg>`;
  const crest = Math.round(height * .68);
  return sharp(Buffer.from(svg)).composite([{
    input: await renderLouranCrest(crest, crest),
    left: Math.round(width * .19 - crest / 2),
    top: Math.round((height - crest) / 2),
  }]).png().toBuffer();
}
