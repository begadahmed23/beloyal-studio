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

// Keep the complete medication list in the artwork, not a native field that
// Wallet can omit. A 144-point store-card strip is still a finite surface.
export function pharmacyMedicationLayout(names: string[]) {
  const columns = names.length <= 3 ? 1 : names.length <= 12 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(names.length / columns));
  const cellWidth = Math.floor((945 - (columns - 1) * 20) / columns);
  const rowHeight = Math.floor(270 / rows);
  return names.map((name, index) => ({
    name, left: 90 + (index % columns) * (cellWidth + 20),
    top: 66 + Math.floor(index / columns) * rowHeight,
    width: cellWidth, height: rowHeight - 5,
  }));
}

export async function renderPharmacyMedicationStrip(names: string[], background: string, foreground: string, stamps: number, target: number) {
  const escape = (v: string) => v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
  const fontfile = path.join(process.cwd(), "lib/wallet/fonts/DejaVuSans.ttf");
  const label = (value: string, width: number, height: number, size: number) =>
    sharp({ text: { text: `<span foreground="${foreground}" weight="bold">${escape(value)}</span>`,
      font: `DejaVu Sans ${size}`, fontfile, rgba: true, width, wrap: "word-char" } })
      .resize(width, height, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const composites: { input: Buffer; left: number; top: number }[] = [];
  const heading = await label("MONTHLY MEDICATIONS / الأدوية الشهرية", 945, 31, 35);
  composites.push({ input: heading, left: 90, top: 31 });
  for (const cell of pharmacyMedicationLayout(names)) {
    // Never abbreviate medication names or omit entries. Wrap and fit each
    // complete name within its own allocated cell.
    const input = await label(cell.name, cell.width, cell.height, 76);
    const { height = 0 } = await sharp(input).metadata();
    composites.push({ input, left: cell.left, top: cell.top + Math.floor((cell.height - height) / 2) });
  }
  const count = Math.min(12, Math.max(1, target));
  const width = Math.min(106, Math.floor((945 - (count - 1) * 12) / count));
  const left = (1125 - (count * width + (count - 1) * 12)) / 2;
  const filledCount = target > 12 ? Math.floor(stamps / target * count) : stamps;
  const capsules = Array.from({ length: count }, (_, index) => {
    const x = left + index * (width + 12);
    const filled = index < filledCount;
    return `<g transform="translate(${x},348)">
      <rect width="${width}" height="43" rx="21.5" fill="${filled ? "url(#gold)" : background}" stroke="${filled ? gold : foreground}" stroke-width="3"/>
      ${filled ? `<path d="M${width/2} 2 h${width/2-21.5} a19.5 19.5 0 0 1 0 39 H${width/2} Z" fill="${cream}"/>` : ""}
      <path d="M${width/2} 3v37" stroke="${filled ? burgundy : foreground}" stroke-width="2"/>
      ${filled ? `<path d="M${width*.19} 21l5 5 9-12" fill="none" stroke="${burgundy}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
    </g>`;
  }).join("");
  const panel = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="432">
    <defs><linearGradient id="gold" x2="100%" y2="100%"><stop stop-color="#FFF1C8"/><stop offset="1" stop-color="#DFAE67"/></linearGradient></defs>
    <rect width="1125" height="432" fill="${background}"/>
    <path d="M90 338H1035" stroke="${foreground}" stroke-opacity=".25" stroke-width="2"/>
    ${capsules}
  </svg>`);
  return sharp(panel).composite(composites).png().toBuffer();
}
