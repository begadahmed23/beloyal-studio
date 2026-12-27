import { BLACK_GOLD_COLORS } from "@/lib/business/black-gold";
import { drawFireyJoinPoster } from "./firey-join-poster";
import { drawMbJoinPoster } from "./mb-join-poster";
import { drawGourmealJoinPoster } from "./gourmeal-join-poster";
import { GOURMEAL } from "@/lib/business/gourmeal";
import { drawJoinPosterCredit } from "./join-poster-credit";

export const POSTER_WIDTH = 420;
export const POSTER_HEIGHT = 720;

export async function exportJoinPoster(
  poster: HTMLElement,
  name: string,
  tagline: string,
  progress: string,
  reward: string,
  brand?: "luxurious-phone" | "cut-n-shave" | "jo" | "bebo" | "oja" | "mb-vape" | "gourmeal" | "firey-nash" | "black-gold",
): Promise<Blob> {
  const qr = poster.querySelector("svg");
  const modules = qr?.viewBox.baseVal.width;
  const path = qr?.querySelector("path:last-of-type")?.getAttribute("d");
  if (!modules || !path) throw new Error("QR code is unavailable.");

  const scale = 3;
  const canvas = document.createElement("canvas");
  canvas.width = POSTER_WIDTH * scale;
  canvas.height = POSTER_HEIGHT * scale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");

  context.scale(scale, scale);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
  context.textAlign = "center";
  context.textBaseline = "middle";

  const text = (value: string, y: number, size: number, weight: number, color = "#111") => {
    context.fillStyle = color;
    context.font = `${weight} ${size}px Arial, sans-serif`;
    context.fillText(value, POSTER_WIDTH / 2, y, 330);
  };

  const logo = poster.querySelector("img");
  if (logo) await logo.decode().catch(() => {});
  if (brand === "cut-n-shave" || brand === "luxurious-phone") {
    if (!logo?.naturalWidth) throw new Error("Missing shop logo");
    const gold = "#e9c781";
    context.fillStyle = "#030303";
    context.fillRect(0,0,420,720);
    if (brand === "luxurious-phone") {
      context.drawImage(logo,156,21,108,108);
      context.fillStyle = "#f3d897";
      context.font = "bold 28px Georgia, serif";
      context.fillText("LUXURIOUS PHONE",210,146,342);
      text("E X P R E S S ®",176,16,700,gold);
      text("ACCESSORIES  &  MAINTENANCE",205,11,500,"#fff1d3");
    } else context.drawImage(logo,0,144,960,672,50,21,320,224);
    context.strokeStyle = "#9a793e";
    context.beginPath();
    context.roundRect(13,13,394,694,16);
    context.stroke();
    for (const y of [237,599]) {
      context.fillStyle = "#987740";
      context.fillRect(48,y,148,1);
      context.fillRect(224,y,148,1);
      context.save();
      context.translate(210,y);
      context.rotate(Math.PI/4);
      context.fillRect(-3,-3,6,6);
      context.restore();
    }
    text("S C A N   T O   J O I N",268,15,700,gold);
    context.fillStyle = "#fff3ce";
    context.beginPath();
    context.roundRect(68,300,284,284,14);
    context.fill();
    text(brand==="luxurious-phone"?"Earn a stamp with every paid visit.":"Earn a stamp with every paid haircut.",628,15,500,"#fff1d3");
    text("AL YASMEEN    ◆    AMMAN",656,11,600,gold);
    text("Powered by BeLoyal",685,10,500,"#c1ac83");
  } else if (brand === "jo" || brand === "bebo") {
    if (!logo?.naturalWidth) throw new Error("Barber logo unavailable");
    // The supplied logo already includes the full BEBO Barbershop name.
    if (brand === "jo") context.drawImage(logo, 40, 22, 340, 181);
    else context.drawImage(logo, 99, 40, 222, 154);
    if (tagline !== "Member rewards") text(tagline, 220, 14, 500, "#555");
    text("Scan to join", 573, 25, 600, brand === "jo" ? "#101632" : "#111");
    text([progress, reward].join(" "), 610, 17, 500, "#444");
    context.fillStyle = brand === "jo" ? "#101632" : "#080808";
    context.fillRect(0, 652, POSTER_WIDTH, POSTER_HEIGHT - 652);
    text("Powered by BeLoyal", 676, 15, 600, "#fff");
    text("getbeloyal.app", 698, 12, 400, "#ccc");
  } else if (brand === "oja") {
    if (!logo?.naturalWidth) throw new Error("OJA wordmark unavailable.");
    const bg = context.createLinearGradient(0, 0, 420, 720);
    bg.addColorStop(0, "#244A3B");
    bg.addColorStop(1, "#102E25");
    context.fillStyle = bg;
    context.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
    context.strokeStyle = "#D5B878";
    context.lineWidth = 1;
    context.strokeRect(17.5, 17.5, 385, 685);
    context.fillStyle = "#FFFFEB";
    context.beginPath();
    context.roundRect(111, 38, 198, 90, 9);
    context.fill();
    const height = 166 * logo.naturalHeight / logo.naturalWidth;
    context.drawImage(logo, 127, 83 - height / 2, 166, height);
    context.fillStyle = "#FFFFEB";
    context.font = "29px Georgia, serif";
    context.fillText("Discover the OJA Clubs", 210, 168, 354);
    text(tagline === "Member rewards" ? "Scan to create your membership" : tagline, 204, 14, 500, "#E4D8BB");
    context.fillStyle = "#FFFFFF";
    context.beginPath();
    context.roundRect(57, 235, 306, 306, 20);
    context.fill();
    context.strokeStyle = "#DBBC7C";
    context.lineWidth = 2;
    context.stroke();
    text(progress, 587, 15, 500, "#FFFFEB");
    text(reward, 615, 15, 500, "#F1D9A2");
    text("Powered by getbeloyal.app", 676, 11, 500, "#D0D9CF");
  } else if (brand === "firey-nash") {
    if (!logo?.naturalWidth || !logo.naturalHeight) throw new Error("Firey Nash wordmark is unavailable.");
    drawFireyJoinPoster(context, logo, tagline);
  } else if (brand === "black-gold") {
    const [gold, pale] = BLACK_GOLD_COLORS;
    const backdrop = context.createRadialGradient(210, 100, 8, 210, 140, 252);
    backdrop.addColorStop(0, "#191919");
    backdrop.addColorStop(1, "#050505");
    context.fillStyle = backdrop;
    context.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

    context.strokeStyle = "#e4ba5155";
    const corners = [
      [22, 22, 1, 1], [398, 22, -1, 1],
      [22, 698, 1, -1], [398, 698, -1, -1],
    ];
    for (const [x, y, dx, dy] of corners) {
      context.beginPath();
      context.moveTo(x, y + dy * 34);
      context.lineTo(x, y);
      context.lineTo(x + dx * 34, y);
      context.stroke();
    }
    if (logo?.naturalWidth && logo.naturalHeight) {
      const ratio = 96 / Math.max(logo.naturalWidth, logo.naturalHeight);
      const width = logo.naturalWidth * ratio;
      const height = logo.naturalHeight * ratio;
      context.drawImage(logo, (POSTER_WIDTH - width) / 2, 43 + (96 - height) / 2, width, height);
    }
    context.fillStyle = gold;
    context.font = "37px Georgia, serif";
    context.fillText(name === "MR LOURAN" ? "MR.Louran" : name, 210, 167, 338);
    text(tagline.toUpperCase(), 203, 12, 600, "#d4ad75");
    context.fillStyle = gold;
    context.save();
    context.translate(210, 230);
    context.rotate(Math.PI / 4);
    context.fillRect(-2, -2, 4, 4);
    context.restore();
    context.strokeStyle = "#e4ba5166";
    context.beginPath();
    context.moveTo(153, 230);
    context.lineTo(199, 230);
    context.moveTo(221, 230);
    context.lineTo(267, 230);
    context.stroke();
    context.fillStyle = "#fffdf7";
    context.beginPath();
    context.roundRect(82, 262, 256, 256, 13);
    context.fill();
    context.strokeStyle = gold;
    context.stroke();
    text("Scan to join", 552, 19, 600, pale);
    text([progress, reward].join(" "), 580, 13, 400, "#d2d2d2");
    context.fillStyle = "#e4ba5155";
    context.fillRect(150, 623, 120, 1);
    text("Powered by getbeloyal.app", 654, 11, 500, "#b8b8b8");
  } else if (brand === "gourmeal") {
    drawGourmealJoinPoster(context, tagline, progress, reward);
  } else if (brand === "mb-vape") {
    if (!logo?.naturalWidth || !logo.naturalHeight) throw new Error("MB logo is unavailable.");
    drawMbJoinPoster(context, logo, name, tagline, progress, reward);
  } else {
    if (logo?.naturalWidth && logo.naturalHeight) {
      const ratio = 96 / Math.max(logo.naturalWidth, logo.naturalHeight);
      const width = logo.naturalWidth * ratio;
      const height = logo.naturalHeight * ratio;
      context.drawImage(logo, (POSTER_WIDTH - width) / 2, 44 + (96 - height) / 2, width, height);
      text(name, 174, 26, 700);
    } else {
      text(name, 134, 30, 700);
    }
    text(tagline.toUpperCase(), 208, 11, 600, "#737373");

    text(progress, 510, 22, 700);
    text(reward, 538, 22, 700);
    text("Scan the QR code to join.", 570, 13, 500, "#737373");
    context.fillStyle = "#e5e5e5";
    context.fillRect(42, 616, 336, 1);
    drawJoinPosterCredit(context, POSTER_WIDTH / 2, 641, "#111111", "#737373");
  }

  // Use whole output pixels per module. The Firey Nash panel reserves four white modules per side.
  const pixelsPerModule = Math.floor(scale * (brand === "cut-n-shave" || brand === "luxurious-phone" ? Math.min(228/modules,278/(modules+8)) : brand === "jo" || brand === "bebo" ? Math.min(274/modules,340/(modules+8)) : brand === "oja" ? Math.min(242 / modules, 294 / (modules + 8)) : brand === "firey-nash" || brand === "black-gold" ? Math.min(210 / modules, 244 / (modules + 8)) : 210 / modules));
  const qrSize = modules * pixelsPerModule;
  context.save();
  context.setTransform(pixelsPerModule, 0, 0, pixelsPerModule,
    Math.floor((canvas.width - qrSize) / 2),
    brand ? Math.floor((({ "luxurious-phone":442, "cut-n-shave":442, jo: 394, bebo: 394, oja: 388, gourmeal: 378, "mb-vape": 363, "firey-nash": 351, "black-gold": 390 })[brand]) * scale - qrSize / 2) : 251 * scale);
  context.fillStyle = brand === "oja" ? "#183A30" : brand === "gourmeal" ? GOURMEAL.green : "#111";
  context.fill(new Path2D(path));
  context.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode the QR poster."));
    }, "image/png");
  });
}
