import sharp from "sharp";
import { scissorsArtwork } from "@/lib/business/black-gold";

export function renderWalidStrip(stamps: number, target: number) {
  const count = Math.min(target, 12);
  const spacing = Math.min(145, 800 / count);
  const radius = Math.min(50, spacing * 0.39);
  const marks = Array.from({ length: count }, (_, i) => {
    const x = 562.5 + (i - (count - 1) / 2) * spacing;
    const earned = i < Math.floor(stamps / target * count);
    return `<g transform="translate(${x} 184.5)"><circle r="${radius}" fill="${earned ? "#dfaf87" : "#182421"}" stroke="${earned ? "#f3cfad" : "#927359"}" stroke-width="3"/><g transform="scale(${radius / 21}) translate(-12 -12)">${scissorsArtwork(earned ? "#10201b" : "#ba977a")}</g></g>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369"><defs><linearGradient id="pine" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#263931"/><stop offset="1" stop-color="#0e1513"/></linearGradient></defs><rect width="1125" height="369" fill="url(#pine)"/><path d="M90 68H536m53 0h446M90 301H536m53 0h446" stroke="#bb9271" opacity=".6" stroke-width="2"/><path d="m562 61 7 7-7 7-7-7zm0 233 7 7-7 7-7-7z" fill="#d0a581"/>${marks}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
