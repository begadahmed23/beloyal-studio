export const BLACK_GOLD_THEME = "BLACK_GOLD";
export const BLACK_GOLD_COLORS = ["#e4ba51", "#f4d98c", "#000000"] as const;
export const LOURAN_LOGO_PATH = "/brands/mr-louran/logo.png";

export function scissorsArtwork(stroke: string) {
  return `<g fill="none" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="6.5" r="3"/><circle cx="5.5" cy="17.5" r="3"/><path d="m7.8 8.25 12.7 8.95M7.8 15.75l12.7-8.95"/></g>`;
}

export const LOURAN_CREST_PATH = "/brands/mr-louran/crest.png";
export const LOURAN_NAME = "MR.Louran";
export const LOURAN_GOLD = "#C9AE7C";
export const LOURAN_INK = "#000000";
export const LOURAN_SURFACE = LOURAN_INK;

export function louranStripPath(stamps: number, target: number) {
  return `/api/wallet/artwork/black-gold?stamps=${stamps}&target=${target}&edition=louran&v=4`;
}
