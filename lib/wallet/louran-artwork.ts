import path from "node:path";
import sharp from "sharp";
import { LOURAN_GOLD, LOURAN_NAME, LOURAN_CREST_PATH, scissorsArtwork } from "../business/black-gold";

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
    text: `<span foreground="${LOURAN_GOLD}">${LOURAN_NAME}</span>`,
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
  const gold = LOURAN_GOLD;
  const width = format === "apple" ? 1125 : 900;
  const height = format === "apple" ? 369 : 300;
  const count = Math.min(target, 12);
  const earned = Math.floor(stamps / target * count);
  const columns = count > 6 ? Math.ceil(count / 2) : count;
  const slots = Array.from({ length: count }, (_, i) => {
    const step = Math.min(66, 276 / columns);
    const rowCount = i < columns ? columns : count - columns;
    const x = 187.5 + (i % columns - (rowCount - 1) / 2) * step;
    const y = count > 6 ? (i < columns ? 35 : 86) : 61;
    const size = Math.min(16, step / 3);
    const filled = i < earned;
    return `<g transform="translate(${x} ${y})"><circle r="${size}" fill="${filled ? gold : "#141414"}" stroke="${filled ? gold : "#796c55"}"/><g transform="translate(-9 -9) scale(.75)">${scissorsArtwork(filled ? "#151515" : gold)}</g></g>`;
  }).join("");
  const top = count > 6 ? 9 : 32;
  const strapHeight = 123 - top * 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 375 123" preserveAspectRatio="none">
    <defs><linearGradient id="leather" x2="0" y2="1"><stop stop-color="#252525"/><stop offset=".4" stop-color="#191919"/><stop offset="1" stop-color="#101010"/></linearGradient></defs>
    <rect width="375" height="123" fill="#000"/>
    <rect x="-3" y="${top}" width="381" height="${strapHeight}" fill="url(#leather)" stroke="#373530"/>
    <path d="M0 ${top + 4}h375 M0 ${top + strapHeight - 4}h375" fill="none" stroke="#776d5a" stroke-width=".65" stroke-dasharray="2 3"/>
    ${slots}
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
