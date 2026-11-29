import type { BusinessType, LoyaltyMode } from "@prisma/client";

export const KATO_MARK = [
  "M250 140 A150 150 0 1 0 250 440 A150 150 0 1 0 250 140 Z M250 174 A116 116 0 1 1 250 406 A116 116 0 1 1 250 174 Z",
  "M180 60 L180 98 C220 120 280 120 320 98 L320 60 C275 90 225 90 180 60 Z",
].join(" ");

const LORETTO_MARK = "M63 134H104V323H218V364H63Z M328 131a117 117 0 1 0 0 234a117 117 0 1 0 0-234Z M328 172a76 76 0 1 1 0 152a76 76 0 1 1 0-152Z";

export const demoCafeCards = {
  kato: {
    id: "kato",
    name: "KATŌ",
    background: "#0D2542",
    ink: "#EFF5FC",
    muted: "#B6C8DD",
    panel: "#173B62",
    panelEnd: "#102B4B",
    stamp: "#EAF2FB",
    mark: KATO_MARK,
    artworkVersion: 1,
  },
  loretto: {
    id: "loretto",
    name: "Loretto",
    background: "#E9E4D8",
    ink: "#382931",
    muted: "#66535C",
    panel: "#714E64",
    panelEnd: "#513447",
    stamp: "#FAEEDC",
    mark: LORETTO_MARK,
    artworkVersion: 4,
  },
} as const;

export type DemoCafeCard = (typeof demoCafeCards)[keyof typeof demoCafeCards];

type Cafe = { name: string; slug: string; businessType: BusinessType; loyaltyMode?: LoyaltyMode };

export function getDemoCafeCard(cafe: Cafe) {
  if (cafe.businessType !== "CAFE" || cafe.loyaltyMode === "POINTS") return null;
  const identity = `${cafe.slug} ${cafe.name}`.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (identity.includes("loretto")) return demoCafeCards.loretto;
  if (identity.includes("kato")) return demoCafeCards.kato;
  return null;
}

export function demoCafeStampSlots(stamps: number, target: number) {
  const count = Math.max(1, Math.min(target, 12));
  const columns = Math.ceil(count / (count > 8 ? 2 : 1));
  const filled = Math.max(0, Math.min(count, Math.floor(stamps * count / Math.max(1, target))));
  return { count, columns, filled };
}

export function demoCafeArtworkPath(
  brand: DemoCafeCard,
  asset: "icon" | "google-strip",
  progress?: { stamps: number; target: number },
) {
  const query = new URLSearchParams({ asset, v: String(brand.artworkVersion) });
  if (progress) {
    query.set("stamps", String(progress.stamps));
    query.set("target", String(progress.target));
  }
  return `/api/wallet/artwork/${brand.id}?${query}`;
}

export function displayWalletReward(name: string): string {
  return name.trim().replace(/(\d+)\s*%\s*off/gi, "$1% off").replace(/\s+/g, " ");
}
