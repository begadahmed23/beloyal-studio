import path from "node:path";
import sharp from "sharp";
import { PHARMACY_COLORS } from "../pharmacy/branding";

const [burgundy, gold, cream] = PHARMACY_COLORS;

export function renderPharmacyWalletIcon(size: number) {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
    <rect width="100" height="100" rx="22" fill="${burgundy}"/>
    <g transform="rotate(-40 50 50)" stroke="${cream}" stroke-width="3">
      <rect x="22" y="36" width="56" height="28" rx="14" fill="${gold}"/>
      <path d="M50 36h14a14 14 0 0 1 0 28H50Z" fill="${cream}"/>
    </g>
  </svg>`)).png().toBuffer();
}

export function renderPharmacyWalletStrip(stamps: number, target: number, format: "apple" | "google") {
  const height = format === "apple" ? 123 : 138;
  const width = 375;
  const perRow = target <= 12 ? Math.min(target, 8) : Math.ceil(target / 3);
  const rows = Math.ceil(target / perRow);
  const marker = Math.min(34, 236 / perRow - 4);
  const xStep = marker + 5;
  const yStep = 26;
  const capsules = Array.from({ length: target }, (_, index) => {
    const column = index % perRow;
    const row = Math.floor(index / perRow);
    const count = Math.min(perRow, target - row * perRow);
    const x = (width - count * xStep + 5) / 2 + column * xStep;
    const y = (height - rows * yStep + 7) / 2 + row * yStep;
    const filled = index < stamps;
    return `<g transform="translate(${x},${y})">
      <rect width="${marker}" height="19" rx="9.5" fill="${filled ? "url(#capsule)" : "#fff6e713"}" stroke="${filled ? cream : "#D7B576"}"/>
      <path d="M${marker / 2} 1v17" stroke="${filled ? burgundy : "#D7B576"}" opacity=".72"/>
    </g>`;
  }).join("");
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="${height * 3}" viewBox="0 0 375 ${height}">
    <defs>
      <linearGradient id="panel" x2="100%" y2="100%"><stop stop-color="#8a3856"/><stop offset="1" stop-color="#461326"/></linearGradient>
      <linearGradient id="capsule" x2="100%" y2="100%"><stop stop-color="#fff1c8"/><stop offset="1" stop-color="#dfae67"/></linearGradient>
    </defs>
    <rect width="375" height="${height}" fill="url(#panel)"/>
    <rect x="16" y="9" width="343" height="${height - 18}" rx="9" fill="none" stroke="${gold}" opacity=".5"/>
    ${capsules}
  </svg>`)).png().toBuffer();
}

export async function renderPharmacyMedicationStrip(names: string[], background: string, foreground: string) {
  const visible = names.slice(0, 10);
  const escape = (v: string) => v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
  const fontfile = path.join(process.cwd(), "lib/wallet/fonts/DejaVuSans.ttf");
  const label = (value: string, width: number, height: number, size: number) => sharp({ text: { text: `<span foreground="${foreground}">${escape(value)}</span>`, font: `DejaVu Sans ${size}`, fontfile, rgba: true } }).resize(width, height, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const composites: { input: Buffer; left: number; top: number }[] = [{ input: await label("MONTHLY MEDICATIONS / الأدوية الشهرية", 810, 38, 33), left: 158, top: 14 }];
  let shortened = false;
  for (let i = 0; i < visible.length; i++) {
    const chars = Array.from(visible[i]);
    shortened ||= chars.length > 30;
    const value = chars.length > 30 ? chars.slice(0,29).join("") + "…" : visible[i];
    composites.push({ input: await label(value, 386, 45, 36), left: 158 + (i % 2) * 405, top: 62 + Math.floor(i / 2) * 51 });
  }
  if (names.length > visible.length || shortened) composites.push({ input: await label(names.length > visible.length ? `+${names.length-visible.length} more · Full list in Details` : "Full names in Details", 810, 33, 30), left: 158, top: 330 });
  return sharp({ create: { width: 1125, height: 369, channels: 4, background } }).composite(composites).png().toBuffer();
}
