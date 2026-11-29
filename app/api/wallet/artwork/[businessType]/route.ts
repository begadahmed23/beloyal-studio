import { renderPharmacyWalletIcon, renderPharmacyWalletStrip } from "@/lib/wallet/pharmacy-artwork";
import sharp from "sharp";
import { demoCafeCards } from "@/lib/business/demo-cafe-cards";
import { renderDemoCafeIcon, renderDemoCafeStrip, renderLorettoWordmark } from "@/lib/wallet/demo-cafe-artwork";
import { businessCardArtwork, isArtworkBusinessType } from "@/lib/business/card-artwork";
import { getBusinessBrandColors, getDefaultBusinessTheme } from "@/lib/cafe-theme";
import { renderMbVapeAppleStrip, renderMbVapeGoogleArtwork, renderMbVapeGoogleLogo, renderMbVapeLogo } from "@/lib/wallet/mb-vape-artwork";
import { renderGourmealIcon, renderGourmealStrip, renderGourmealWordmark } from "@/lib/wallet/gourmeal-artwork";

export const runtime = "nodejs";

const imageResponse = (png: Buffer) => new Response(new Uint8Array(png), {
  headers: {
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=3600, s-maxage=86400",
    "X-Content-Type-Options": "nosniff",
  },
});

export async function GET(request: Request, { params }: { params: Promise<{ businessType: string }> }) {
  const { businessType } = await params;
  const colors = new URL(request.url).searchParams;
  if (businessType === "pharmacy") {
    if (colors.get("asset") === "icon") return imageResponse(await renderPharmacyWalletIcon(660));
    const target = Number(colors.get("target"));
    const stamps = Number(colors.get("stamps"));
    if (!colors.has("stamps") || !Number.isInteger(stamps) || !Number.isInteger(target) ||
      target < 1 || target > 29 || stamps < 0 || stamps > target) return new Response(null, { status: 400 });
    return imageResponse(await renderPharmacyWalletStrip(stamps, target, "google"));
  }
  if (businessType === "gourmeal") {
    const asset = colors.get("asset");
    if (asset === "icon") return imageResponse(await renderGourmealIcon(660));
    if (asset === "wide-icon") return imageResponse(await renderGourmealIcon(1280, 400));
    if (asset === "wide-logo") return imageResponse(await renderGourmealWordmark(1280, 400));
    if (asset !== "strip" && asset !== "google-strip") return new Response(null, { status: 404 });

    const targetText = colors.get("target") ?? "7";
    const stampsText = colors.get("stamps") ?? "0";
    const target = Number(targetText);
    const stamps = Number(stampsText);
    if (!/^[1-9]\d?$/.test(targetText) || !/^(0|[1-9]\d?)$/.test(stampsText) || stamps > target) {
      return new Response(null, { status: 400 });
    }
    return imageResponse(await renderGourmealStrip(stamps, target, asset === "google-strip" ? "google" : "apple"));
  }
  if (businessType === "kato" || businessType === "loretto") {
    const brand = demoCafeCards[businessType];
    const asset = colors.get("asset");
    if (asset === "icon") return imageResponse(await renderDemoCafeIcon(brand, 660));
    if (asset === "logo" && businessType === "loretto") return imageResponse(await renderLorettoWordmark());
    if (asset !== "strip" && asset !== "google-strip") return new Response(null, { status: 404 });

    const stampText = colors.get("stamps") ?? "0";
    const targetText = colors.get("target") ?? "6";
    const stamps = Number(stampText);
    const target = Number(targetText);
    if (!/^\d{1,2}$/.test(stampText) || !/^[1-9]\d?$/.test(targetText) || stamps > target) {
      return new Response(null, { status: 400 });
    }
    return imageResponse(await renderDemoCafeStrip(brand, stamps, target, asset === "google-strip" ? "google" : "apple"));
  }
  if (businessType === "mb-vape") {
    const asset = colors.get("asset");
    if (asset === "logo") return imageResponse(await renderMbVapeLogo(696, 485));
    if (asset === "icon") return imageResponse(await renderMbVapeLogo(720, 720, "#ffffff", 112));
    if (asset === "wide-logo") return imageResponse(await renderMbVapeLogo(1280, 400, "transparent"));
    if (asset === "google-logo") return imageResponse(await renderMbVapeGoogleLogo());
    if (asset !== null && asset !== "strip") return new Response(null, { status: 404 });

    const targetText = colors.get("target") ?? "6";
    const stampsText = colors.get("stamps") ?? "0";
    const validCount = /^(?:0|[1-9][0-9]?)$/;
    const target = Number(targetText);
    const stamps = Number(stampsText);
    if (!validCount.test(targetText) || !validCount.test(stampsText) || target === 0 || stamps > target) {
      return new Response(null, { status: 400 });
    }
    const render = asset === "strip" ? renderMbVapeAppleStrip : renderMbVapeGoogleArtwork;
    return imageResponse(await render(stamps, target));
  }

  if (!isArtworkBusinessType(businessType)) return new Response(null, { status: 404 });
  const [primary, secondary, background] = getBusinessBrandColors(getDefaultBusinessTheme(businessType), businessType, {
    primaryColor: colors.get("primary") ? `#${colors.get("primary")}` : null,
    secondaryColor: colors.get("secondary") ? `#${colors.get("secondary")}` : null,
    backgroundColor: colors.get("background") ? `#${colors.get("background")}` : null,
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400" viewBox="0 0 375 125">
    <rect width="375" height="125" fill="${background}" />
    <rect width="375" height="125" fill="${secondary}" opacity=".12" />
    ${businessCardArtwork(businessType, primary, 0.8)}
    <rect x="22" y="29" width="59" height="3" rx="1.5" fill="${primary}" />
  </svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return imageResponse(png);
}
