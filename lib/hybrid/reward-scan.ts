export function rewardScan(value: string) {
  const match = /^BHQ1:([A-F0-9]{8}):(\d{1,2}):(\d{13}):([a-f0-9]{32})$/i.exec(
    value,
  );
  if (!match) return null;
  return {
    memberNumber: "BL-" + match[1].toUpperCase(),
    index: +match[2],
    expires: +match[3],
    signature: match[4].toLowerCase(),
  };
}
export function rewardTask(type: string) {
  return ["first", "package"].includes(type)
    ? "purchase"
    : type === "single"
      ? "single"
      : "redeem";
}

export function requiresRewardCode(ojaStaff: boolean, op: { shop?: number[]; gifts?: string[] }) {
  return !!op.gifts?.length || (!ojaStaff && !!op.shop?.length);
}
