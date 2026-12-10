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
    const step = Math.min(58, 276 / columns);
    const rowCount = i < columns ? columns : count - columns;
    const x = 187.5 + (i % columns - (rowCount - 1) / 2) * step;
    const y = count > 6 ? (i < columns ? 35 : 86) : 61;
    const size = Math.min(23, step / 2.45 - 1);
    const filled = i < earned;
    return `<g transform="translate(${x} ${y})"><rect x="-${size}" y="-${size}" width="${size * 2}" height="${size * 2}" rx="7" fill="${filled ? gold : "#000000"}" stroke="${gold}" stroke-width="1" transform="rotate(45) scale(.84)"/><g transform="translate(-10 -10) scale(.85)">${scissorsArtwork(filled ? "#000000" : gold)}</g></g>`;
  }).join("");
  const lines = Array.from({ length: 15 }, (_, i) =>
    `<path d="M-${36 + i * 5} -20 Q${128 + i * 8} 17 ${123 + i * 11} 167"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 375 123" preserveAspectRatio="none">
  <rect width="375" height="123" fill="#000000"/>
  <g fill="none" stroke="${gold}" stroke-opacity=".28" stroke-width=".55">${lines}<path d="M26 15H349M26 108H349"/></g>
  ${slots}
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
