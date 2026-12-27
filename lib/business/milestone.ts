export type Milestone = {
  milestoneAt?: number | null;
  milestoneLabel?: string | null;
  milestoneReward?: string | null;
};

export function validBadge(label: string) {
  return /^(?:[1-9][0-9]?%|100%|[A-Z]{1,4}|🎁)$/u.test(label);
}

export function validMilestone(rule: Milestone, target: number) {
  return (
    Number.isInteger(rule.milestoneAt) &&
    Number(rule.milestoneAt) > 0 &&
    Number(rule.milestoneAt) < target &&
    target <= 29 &&
    typeof rule.milestoneReward === "string" &&
    rule.milestoneReward.trim().length > 0 &&
    rule.milestoneReward.length <= 100 &&
    typeof rule.milestoneLabel === "string" &&
    validBadge(rule.milestoneLabel)
  );
}

export const phoneStamp = '<rect x="-21" y="-34" width="42" height="68" rx="8"/><path d="M-7 -24H7M-6 24H6" stroke-linecap="round"/>';
export const caseStamp = '<rect x="-22" y="-35" width="44" height="70" rx="9"/><rect x="-13" y="-26" width="13" height="18" rx="5"/>';

export function milestoneStrip(
  stamps: number,
  target: number,
  at: number,
  label: string,
  used: boolean,
  drawText?: (value:string,x:number,y:number,ink:string)=>void,
  phone = false,
) {
  if (
    !validBadge(label) ||
    !Number.isInteger(target) ||
    target < 2 ||
    target > 29 ||
    !Number.isInteger(at) ||
    at < 1 ||
    at >= target ||
    !Number.isInteger(stamps) ||
    stamps < 0 ||
    stamps > target
  )
    throw new Error("Invalid stamp artwork");
  const rows = Math.ceil(target / (target <= 10 ? 5 : 8));
  const columns = Math.ceil(target / rows);
  const step = Math.min(186, 960 / columns, 336 / rows);
  const marks = Array.from({ length: target }, (_, i) => {
    const n = i + 1,
      row = Math.floor(i / columns);
    const x =
      562.5 +
      ((i % columns) - (Math.min(columns, target - row * columns) - 1) / 2) *
        step;
    const y = 184.5 + (row - (rows - 1) / 2) * step;
    const special = n === at || n === target;
    const filled = n <= stamps;
    const ink = filled ? "#100d08" : special ? "#f7d688" : "#aa9876";
    const content =
      n === at && used
        ? '<path d="M-26 0l17 17 35-37"/>'
        : phone && !special ? phoneStamp
        : phone && n===at && label==="🎁" ? caseStamp
        : n === target || (n === at && label === "🎁")
          ? '<path d="M-27 -5h54v33h-54zM-31 -17h62v12h-62zM0 -17v45M0 -17c-37 1-21-32-7-15zM0 -17c37 1 21-32 7-15z"/>'
          : "";
    if (!content && drawText) drawText(n === at ? label : String(n),x,y,ink);
    return `<g transform="translate(${x} ${y}) scale(${step / 168})">
      <circle r="64" fill="${filled ? "url(#gold)" : "#100e0b"}" stroke="${special ? "#ffdb89" : "#71603c"}" stroke-width="${special ? 4 : 2}"/>
      ${special ? '<circle r="72" fill="none" stroke="#c19d55" stroke-width="2"/>' : ""}
      ${
        content
          ? `<g stroke="${ink}" stroke-width="6" stroke-linejoin="round" fill="none">${content}</g>`
          : drawText ? "" : `<text text-anchor="middle" y="14" font-family="sans-serif" font-size="${special ? 36 : 41}" font-weight="bold" fill="${ink}">${n === at ? label : n}</text>`
      }
    </g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1125" height="369" viewBox="0 0 1125 369"><defs><linearGradient id="gold" x2="0.8" y2="1"><stop stop-color="#fff1c2"/><stop offset="1" stop-color="#cf9b3f"/></linearGradient></defs><rect width="1125" height="369" fill="#050505"/>${marks.join("")}</svg>`;
}

// Studio enables the second reward. Owners can edit its terms without
// changing eligibility flags or resetting a member's redemption history.
export function ownerMilestonePatch(body: Record<string, unknown>, current?: {
  milestoneAt: number | null; loyaltyMode: string;
} | null) {
  const editing = body.section === "loyalty" &&
    ["milestoneAt","milestoneReward","milestoneLabel"].some(k => Object.hasOwn(body,k));
  const target = Number(body.rewardTarget) - 1;
  if (!editing) {
    if (current?.milestoneAt && body.rewardTarget != null &&
        (target <= current.milestoneAt || target > 29))
      throw new Error("Choose a final stamp after the first reward, up to 29.");
    return {};
  }
  if (!current?.milestoneAt || current.loyaltyMode !== "STAMPS")
    throw new Error("This card does not have an intermediate reward.");
  const rule = {
    milestoneAt: typeof body.milestoneAt === "number" ? body.milestoneAt : NaN,
    milestoneLabel: typeof body.milestoneLabel === "string" ? body.milestoneLabel.trim().toUpperCase() : "",
    milestoneReward: typeof body.milestoneReward === "string" ? body.milestoneReward.trim() : "",
  };
  if (!Number.isInteger(target) || !validMilestone(rule,target))
    throw new Error("Choose a reward before the final stamp, a badge (20%, GIFT or 🎁) and a reward name.");
  return rule;
}
