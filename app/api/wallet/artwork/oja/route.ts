import sharp from "sharp";
import path from "node:path";
import { ribbon } from "@/lib/hybrid/ribbon";

const png = {
  "Content-Type": "image/png",
  "Cache-Control": "public, max-age=86400, s-maxage=604800",
};

async function lettering(text: string, size: number, y: number) {
  const { data, info } = await sharp({
    text: {
      text: '<span foreground="#FFE3A1">' + text + "</span>",
      fontfile: path.join(process.cwd(), "lib/wallet/fonts/DejaVuSans.ttf"),
      font: "DejaVu Sans " + size,
      rgba: true,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return {
    input: data,
    left: Math.round((1125 - info.width) / 2),
    top: y - Math.round(info.height / 2),
  };
}
function grid(target: number, count: number, stars: number[]) {
  const rows = Math.ceil(target / Math.max(5, Math.ceil(target / 3)));
  const cols = Math.ceil(target / rows);
  const step = Math.min(154, 875 / cols);
  const radius = Math.min(47, step * 0.36, 135 / rows);
  return Array.from({ length: target }, (_, i) => {
    const row = Math.floor(i / cols);
    const x =
      562.5 +
      ((i % cols) - (Math.min(cols, target - row * cols) - 1) / 2) * step;
    const y = 184.5 + (row - (rows - 1) / 2) * Math.min(126, 306 / rows);
    const earned = i < count,
      star = stars.includes(i + 1);
    const ink = star ? "#FFE09A" : "#FFFDEB";
    const mark = star
      ? '<path d="M0 -30Q4 -5 29 0Q4 5 0 30Q-4 5 -29 0Q-4 -5 0 -30Z"/>'
      : earned
        ? '<path d="M-20 0L-5 15L21 -15" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="8"/>'
        : "";
    return `<g transform="translate(${x} ${y}) scale(${radius / 46})">
      <rect x="-46" y="-46" width="92" height="92" rx="33" fill="${earned ? ink : "none"}" stroke="${ink}" stroke-width="4" stroke-opacity="${star || earned ? 1 : 0.62}"/>
      <g stroke="${earned ? "#183F32" : ink}" stroke-width="5" fill="${earned ? "#183F32" : "none"}">${mark}</g></g>`;
  }).join("");
}
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const invalid = () => new Response(null, { status: 400 });
  const gold = q.get("tier") === "gold";
  let art = ribbon(gold);
  const layers: Awaited<ReturnType<typeof lettering>>[] = [];
  if (gold) {
    const left = q.get("left") ?? "";
    if (!/^(none|[0-9]{1,3}|1000)$/.test(left)) return invalid();
    layers.push(
      await lettering("G O L D   C L U B", 38, 91),
      await lettering(
        left === "none"
          ? "No active package"
          : left + (left === "1" ? " session left" : " sessions left"),
        62,
        244,
      ),
    );
  } else {
    const n = q.get("target") ?? "",
      c = q.get("count") ?? "",
      marks = q.get("stars") ?? "";
    if (
      q.get("tier") !== "standard" ||
      !/^\d{1,2}$/.test(n) ||
      !/^\d{1,2}$/.test(c) ||
      +n < 1 ||
      +n > 30 ||
      +c > +n ||
      marks.length > 90 ||
      (marks && !/^\d{1,2}(,\d{1,2})*$/.test(marks))
    )
      return invalid();
    art = art.replace(
      "</svg>",
      grid(+n, +c, marks.split(",").map(Number)) + "</svg>",
    );
  }
  const result = await sharp(Buffer.from(art))
    .composite(layers)
    .png()
    .toBuffer();
  return new Response(new Uint8Array(result), { headers: png });
}
