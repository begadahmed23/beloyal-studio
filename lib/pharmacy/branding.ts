export const PHARMACY_COLORS: [string, string, string] = ["#651E35", "#AD864A", "#FFF6E7"];

export function pharmacyArtworkPath(stamps: number, target: number) {
  return `/api/wallet/artwork/pharmacy?stamps=${stamps}&target=${target}`;
}
