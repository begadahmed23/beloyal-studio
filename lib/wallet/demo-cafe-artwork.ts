import sharp from "sharp";
import { demoCafeCards, demoCafeStampSlots, type DemoCafeCard } from "../business/demo-cafe-cards";

export function renderDemoCafeIcon(brand: DemoCafeCard, size: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 500 500">
    <rect width="500" height="500" fill="${brand.background}"/>
    <path d="${brand.mark}" fill="${brand.ink}" fill-rule="evenodd" transform="translate(65 65) scale(.74)"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export function renderDemoCafeStrip(brand: DemoCafeCard, stamps: number, target: number, platform: "apple" | "google" = "apple") {
  const { count, columns, filled } = demoCafeStampSlots(stamps, target);
  const rows = Math.ceil(count / columns);
  const step = Math.min(46, 246 / columns, 84 / rows);
  const radius = step * 0.4;
  const cells = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const rowLength = Math.min(columns, count - row * columns);
    const x = 187.5 + (index % columns - (rowLength - 1) / 2) * step;
    const y = 61.5 + (row - (rows - 1) / 2) * step;
    const active = index < filled;
    const markSize = radius * 1.46;
    const mark = active
      ? `<path d="${brand.mark}" fill="${brand.panelEnd}" fill-rule="evenodd" transform="translate(${-markSize / 2} ${-markSize / 2}) scale(${markSize / 500})"/>`
      : `<circle r="1.6" fill="${brand.stamp}" fill-opacity=".55"/>`;
    return `<g transform="translate(${x} ${y})">
      <circle r="${radius}" fill="${brand.stamp}" fill-opacity="${active ? 1 : 0.05}"
        stroke="${brand.stamp}" stroke-opacity="${active ? 1 : 0.46}" stroke-width=".85"/>
      ${mark}
    </g>`;
  }).join("");

  const [width, height] = platform === "google" ? [1032, 336] : [1125, 369];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 375 123" preserveAspectRatio="none">
    <defs>
      <linearGradient id="panel" x2="1" y2="1">
        <stop stop-color="${brand.panel}"/><stop offset="1" stop-color="${brand.panelEnd}"/>
      </linearGradient>
      <clipPath id="edge"><rect x="18" y="7" width="339" height="109" rx="16"/></clipPath>
    </defs>
    <rect width="375" height="123" fill="${brand.background}"/>
    <g clip-path="url(#edge)">
      <rect x="18" y="7" width="339" height="109" fill="url(#panel)"/>
      <g fill="none" stroke="${brand.stamp}" stroke-opacity=".13" stroke-width=".65">
        <rect x="24" y="13" width="327" height="97" rx="12"/>
        <circle cx="348" cy="114" r="45"/><circle cx="348" cy="114" r="61"/><circle cx="348" cy="114" r="77"/>
      </g>
      ${cells}
    </g>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export function renderLorettoWordmark() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="200" viewBox="0 0 900 200">
    <text x="450" y="141" text-anchor="middle" font-size="116" font-weight="bold" letter-spacing="7"
      font-family="Georgia,Times New Roman,serif" fill="${demoCafeCards.loretto.ink}">LORETTO</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
