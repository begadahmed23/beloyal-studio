export const campaignSegments = [
  { id: "all", label: "All Wallet members", description: "Members with a detected Wallet card." },
  { id: "gold", label: "Gold", description: "Members currently in Gold." },
  { id: "standard", label: "Standard", description: "Members currently collecting stamps." },
  { id: "expiring", label: "Expiring · 7 days", description: "Active packages ending within seven days, excluding frozen and completed packages." },
  { id: "reward_ready", label: "Reward ready", description: "Members with a currently available, unredeemed loyalty reward." },
  { id: "inactive_14", label: "Inactive · 14+ days", description: "No recorded visit for at least 14 days." },
  { id: "inactive_30", label: "Inactive · 30+ days", description: "No recorded visit for at least 30 days." },
] as const;
export type CampaignSegment = typeof campaignSegments[number]["id"];
export const MAX_CAMPAIGN_RECIPIENTS = 50;
export type CampaignMember = {
  id: string; name: string; memberNumber: string; devices: number;
  joinLocationName: string | null;
  offersStatus: "enabled" | "missing" | "withdrawn";
  lastVisitAt: string | null; inactiveDays: number;
  segments: CampaignSegment[];
};
const DAY = 86400000;
export function memberSegments(createdAt: Date, lastVisitAt: Date | null, now: Date, rewardReady = false) {
  const inactiveDays = Math.max(0, Math.floor((now.getTime() - (lastVisitAt ?? createdAt).getTime()) / DAY));
  const segments: CampaignSegment[] = ["all"];
  if (rewardReady) segments.push("reward_ready");
  if (inactiveDays >= 14) segments.push("inactive_14");
  if (inactiveDays >= 30) segments.push("inactive_30");
  return { inactiveDays, segments };
}
function calendar(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date);
  const part = (type: string) => Number(parts.find(p => p.type === type)!.value);
  return { year: part("year"), month: part("month"), day: part("day") };
}
export function daysUntilBirthday(birthday: Date, now: Date, timezone: string) {
  const today = calendar(now, timezone);
  const todayNumber = Date.UTC(today.year, today.month - 1, today.day);
  const occurrence = (year: number) => {
    const month = birthday.getUTCMonth();
    // Match existing birthday rewards: Feb 29 birthdays use Feb 28 in non-leap years.
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Date.UTC(year, month, Math.min(birthday.getUTCDate(), last));
  };
  let next = occurrence(today.year);
  if (next < todayNumber) next = occurrence(today.year + 1);
  return Math.round((next - todayNumber) / DAY);
}
