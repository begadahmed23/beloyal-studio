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

export const LOURAN_HEADER_WIDTH = 144;
export const LOURAN_HEADER_HEIGHT = 50;

export async function renderLouranHeader() {
  const wordmark = await sharp({ text: {
    text: `<span foreground="${BLACK_GOLD_COLORS[0]}">MR LOURAN</span>`,
    font: "DejaVu Sans Bold 46",
    fontfile: path.join(process.cwd(), "lib/wallet/fonts/DejaVuSans.ttf"),
    rgba: true,
  } }).resize(278, 54, { fit: "contain", background: "#00000000" }).png().toBuffer();
  return sharp({ create: { width: LOURAN_HEADER_WIDTH * 3, height: LOURAN_HEADER_HEIGHT * 3, channels: 4, background: "#00000000" } })
    .composite([
      { input: await renderLouranCrest(130, 130), left: 0, top: 10 },
      { input: wordmark, left: 148, top: 48 },
    ]).png().toBuffer();
}

export async function renderLouranStrip(stamps: number, target: number, format: "apple" | "google") {
  const [gold, pale] = BLACK_GOLD_COLORS;
  const width = format === "apple" ? 1125 : 900;
  const height = format === "apple" ? 369 : 300;
  const count = Math.min(target, 12);
  const earned = Math.floor(stamps / target * count);
  const columns = count > 6 ? Math.ceil(count / 2) : count;
  const slots = Array.from({ length: count }, (_, i) => {
    const step = Math.min(58, 276 / columns);
    const rowCount = i < columns ? columns : count - columns;
    const x = 187.5 + (i % columns - (rowCount - 1) / 2) * step;
    const y = count > 6 ? (i < columns ? 35 : 86) : 61;
    const size = Math.min(23, step / 2.45 - 1);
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
  <g fill="none" stroke="#dfad63" stroke-opacity=".28" stroke-width=".55">${lines}<path d="M26 15H349M26 108H349"/></g>
  ${slots}
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
