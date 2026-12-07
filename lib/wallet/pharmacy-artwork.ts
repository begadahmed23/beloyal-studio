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
  const rowHeight = Math.floor(288 / rows);
  return names.map((name, index) => ({
    name, left: 90 + (index % columns) * (cellWidth + 20),
    top: 57 + Math.floor(index / columns) * rowHeight,
    width: cellWidth, height: rowHeight - 5,
  }));
}

const escapeMarkup = (v: string) => v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

// All coordinates are @3x. Keep text in the center 315 points for narrow displays.
async function almaMedicationRows(names: string[]) {
  const fontfile = path.join(process.cwd(), "lib/wallet/fonts/DejaVuSans.ttf");
  const layers: { input: Buffer; left: number; top: number }[] = [];
  const rules: string[] = [];
  async function text(value: string, size: number, bold = false, wrap = false) {
    return sharp({ text: {
      text: `<span foreground="${burgundy}">${escapeMarkup(value)}</span>`,
      font: `DejaVu Sans ${bold ? "Bold " : ""}${size}`, fontfile, rgba: true, dpi: 72,
      ...(wrap ? { width: 815, wrap: "word-char" as const } : {}),
    } }).png().toBuffer({ resolveWithObject: true });
  }
  const heading = await text("Monthly Medications", 58, true);
  layers.push({ input: heading.data, left: 90, top: 14 });
  const panel = `<rect x="65" y="4" width="995" height="339" rx="20" fill="${cream}"/>`;
  if (names.length >= 4) {
    const labels = [];
    for (const name of names) {
      let label = await text(name, 47);
      if (label.info.width > 418) label = await text(name, 42);
      if (label.info.width <= 418 && label.info.height <= 70) labels.push({ ...label, name });
      if (labels.length === 6) break;
    }
    const count = labels.length;
    if (count >= 2) {
      const arabicFirst = /\p{Script=Arabic}/u.test(labels[0].name.match(/\p{L}/u)?.[0] ?? "");
      labels.forEach((label, index) => {
        const column = arabicFirst ? 1 - index % 2 : index % 2;
        const x = 90 + column * 485;
        const y = 84 + Math.floor(index / 2) * 84;
        const rtl = /\p{Script=Arabic}/u.test(label.name.match(/\p{L}/u)?.[0] ?? "");
        const icon = rtl ? x + 442 : x + 18;
        layers.push({ input: label.data, left: rtl ? x + 417 - label.info.width : x + 43,
          top: y + Math.floor((84 - label.info.height) / 2) });
        rules.push(`<path d="M${x} ${y}h460" stroke="${gold}" opacity=".46" stroke-width="2"/>
          <g transform="translate(${icon} ${y + 42}) rotate(-38)" stroke="${burgundy}" stroke-width="3">
          <rect x="-15" y="-7" width="30" height="14" rx="7" fill="${cream}"/>
          <path d="M0 -7h8a7 7 0 0 1 0 14H0Z" fill="${gold}"/></g>`);
      });
      if (count < names.length) {
        const hint = await text(`+${names.length - count} in Details`, 36);
        layers.push({ input: hint.data, left: 1035 - hint.info.width, top: 22 });
      }
      return { layers, decoration: panel + rules.join("") };
    }
  }
  let y = 84;
  let shown = 0;
  for (const name of names.slice(0, 3)) {
    const label = await text(name, 51, false, true);
    const rowHeight = Math.max(82, label.info.height + 20);
    // Keep the full name and strength together. Reserve room for overflow guidance.
    const bottom = shown + 1 < names.length ? 286 : 342;
    if (y + rowHeight > bottom) break;
    const firstLetter = name.match(/\p{L}/u)?.[0] ?? "";
    const rtl = /\p{Script=Arabic}|\p{Script=Hebrew}/u.test(firstLetter);
    const iconX = rtl ? 1010 : 115;
    layers.push({ input: label.data, left: rtl ? 970 - label.info.width : 155,
      top: y + Math.floor((rowHeight - label.info.height) / 2) });
    rules.push(`<path d="M90 ${y}h945" stroke="${gold}" opacity=".46" stroke-width="2"/>
      <g transform="translate(${iconX} ${y + rowHeight / 2}) rotate(-38)" stroke="${burgundy}" stroke-width="3">
        <rect x="-19" y="-9" width="38" height="18" rx="9" fill="${cream}"/>
        <path d="M0 -9h10a9 9 0 0 1 0 18H0Z" fill="${gold}"/>
      </g>`);
    shown++;
    y += rowHeight;
  }
  if (!names.length || shown < names.length) {
    const message = !names.length ? "No medications recorded" : `${names.length - shown} in Pass Details ›`;
    const hint = await text(message, 44);
    layers.push({ input: hint.data, left: 90, top: y + 10 });
  }
  return { layers, decoration: panel + rules.join("") };
}

export async function renderPharmacyMedicationStrip(names: string[], background: string, foreground: string, stamps: number, target: number, alma = false) {
  const fontfile = path.join(process.cwd(), "lib/wallet/fonts/DejaVuSans.ttf");
  const label = async (value: string, width: number, height: number, size: number) => {
    // Fit at a native font size before resorting to bitmap scaling. Wrapping a
    // huge font and shrinking the entire image produces unnecessarily tiny text.
    const render = (fontSize: number) => sharp({ text: {
      text: `<span foreground="${foreground}" weight="bold">${escapeMarkup(value)}</span>`,
      font: `DejaVu Sans Bold ${fontSize}`, fontfile, rgba: true, width, wrap: "word-char", dpi: 72,
    } }).png().toBuffer({ resolveWithObject: true });
    const largest = await render(size);
    if (largest.info.width <= width && largest.info.height <= height) return largest.data;
    let low = 12, high = size - 1;
    let best: Buffer | undefined;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const result = await render(middle);
      if (result.info.width <= width && result.info.height <= height) {
        best = result.data;
        low = middle + 1;
      } else high = middle - 1;
    }
    if (best) return best;
    // Preserve the full name even for unusually long entries or very large lists.
    const smallest = await render(12);
    return sharp(smallest.data).resize(width, height, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  };
  const composites: { input: Buffer; left: number; top: number }[] = [];
  let separators: string;
  if (alma) {
    const rows = await almaMedicationRows(names);
    composites.push(...rows.layers);
    separators = rows.decoration;
  } else {
    const cells = pharmacyMedicationLayout(names);
    const headingPromise = label("MONTHLY MEDICATIONS / الأدوية الشهرية", 945, 44, 48);
    // Bound parallel rendering to keep large lists from saturating memory.
    // All buffers are request-local and never cached or written to disk.
    for (let i = 0; i < cells.length; i += 4) {
      const batch = await Promise.all(cells.slice(i, i + 4).map(async cell => {
        const input = await label(cell.name, cell.width, cell.height, 82);
        const { height = 0 } = await sharp(input).metadata();
        return { input, left: cell.left, top: cell.top + Math.floor((cell.height - height) / 2) };
      }));
      composites.push(...batch);
    }
    composites.push({ input: await headingPromise, left: 90, top: 8 });
    // Draw a small separator in the existing column gutter, not inside the text.
    // This preserves the full width and font size of each medication name.
    separators = cells.flatMap((cell, index) => {
      const next = cells[index + 1];
      if (!next || next.top !== cell.top) return [];
      return [`<circle cx="${cell.left + cell.width + 10}" cy="${cell.top + cell.height / 2}" r="5" fill="${gold}"/>`];
    }).join("");
  }
  const count = Math.min(12, Math.max(1, target));
  const step = Math.min(116, Math.floor(945 / count));
  const diameter = Math.min(66, step - 10);
  const filledCount = target > 12 ? Math.floor(stamps / target * count) : stamps;
  const capsules = Array.from({ length: count }, (_, index) => {
    const x = 562.5 + (index - (count - 1) / 2) * step;
    const filled = index < filledCount;
    return `<g transform="translate(${x},389) scale(${diameter / 112})">
      <circle r="54" fill="${filled ? "#3B1022" : "#F2E5D4"}" opacity=".28" transform="translate(0,4)"/>
      <circle r="54" fill="${filled ? "url(#stamp)" : cream}" stroke="${filled ? gold : "#C9AB91"}" stroke-width="4"/>
      <circle r="47" fill="none" stroke="${filled ? "#E7C995" : "#DECCB7"}" stroke-width="1.5"/>
      <g transform="rotate(-42)" stroke="${filled ? "#F6E5C4" : burgundy}" stroke-width="2.7">
        <rect x="-35" y="-15" width="70" height="30" rx="15" fill="${filled ? "url(#pill)" : "#F0DCE1"}"/>
        <path d="M0 -15h20a15 15 0 0 1 0 30H0Z" fill="${filled ? cream : "#FFF9EF"}"/>
        <path d="M0 -14v28" stroke="${filled ? burgundy : "#A37483"}"/>
      </g>
      ${filled ? '<circle cx="37" cy="37" r="16" fill="#F5DC9D" stroke="#651E35" stroke-width="2"/><path d="M30 37l5 5 9-11" stroke="#651E35" fill="none" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>' : ""}
    </g>`;
  }).join("");
  const panel = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="432">
    <defs>
      <linearGradient id="stamp" x2="100%" y2="100%"><stop stop-color="#8A3856"/><stop offset="1" stop-color="#461326"/></linearGradient>
      <linearGradient id="pill" x2="100%" y2="100%"><stop stop-color="#FFF1C8"/><stop offset="1" stop-color="#AD864A"/></linearGradient>
    </defs>
    <rect width="1125" height="432" fill="${background}"/>
    ${separators}
    <rect x="76" y="351" width="973" height="76" rx="23" fill="#EBDDCC" stroke="#D8C1A5" stroke-width="2"/>
    ${capsules}
  </svg>`);
  return sharp(panel).composite(composites).png().toBuffer();
}
