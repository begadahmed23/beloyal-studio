import type { Rules } from "./rules";
type Bonus = Rules["bonuses"][number];
export const bonusTitles = {
  first: "First package",
  renew: "Early renewal",
  upgrade: "Larger package",
  monthly: "Monthly attendance",
  friendVisit: "Friend’s first single",
  friendPackage: "Friend’s first package",
};
export function pointSource(source: string) {
  if (source.startsWith("monthly"))
    return "Monthly attendance · " + source.slice(7) + " sessions";
  return (
    (
      {
        base: "Package points",
        adjustment: "Owner adjustment",
        reception: "Reception bonus",
        ...bonusTitles,
      } as Record<string, string>
    )[source] ?? source
  );
}
export function condition(b: Bonus) {
  const n = b.threshold;
  switch (b.kind) {
    case "first":
      return "First purchase of a package with at least " + n + " sessions.";
    case "renew":
      return "Buy a new package of at least " + n + " sessions before the current one expires, with sessions left.";
    case "upgrade":
      return (
        "Buy a package with at least " +
        n +
        " more session" +
        (n === 1 ? "" : "s") +
        " than the previous one."
      );
    case "monthly":
      return (
        "Reach " +
        n +
        " package sessions in one calendar month. Each milestone pays once."
      );
    case "friendVisit":
      return "The referrer earns this when their friend pays full price for a single session for the first time.";
    case "friendPackage":
      return (
        "The referrer earns this if the friend’s first package has " +
        n +
        " or more sessions."
      );
  }
}

export function standardReferral(b: Bonus) {
  if (b.kind === "friendVisit") return "+1 stamp · Friend’s first paid single session";
  if (b.kind === "friendPackage") return "+2 stamps · Friend’s first package of any size";
  return "";
}

export function bonusValue(b: Bonus, dual?: boolean) {
  const standard = dual && standardReferral(b);
  return (standard ? standard.split(" · ")[0] + " / Gold " : "") + "+" + b.amount + " pts";
}

export function bonusDetails(b: Bonus, dual?: boolean) {
  const standard = dual && standardReferral(b);
  return standard ? "Standard " + standard + ". Gold · " + condition(b) : condition(b);
}
