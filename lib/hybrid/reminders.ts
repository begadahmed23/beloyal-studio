import type { Rules } from "./rules";
import { type Member, day, status } from "./engine";
import { date } from "./display";
export function reminders(m: Member, r: Rules, now: number, zone: string) {
  const due: { id: string; text: string }[] = [];
  function add(id: string, end: number, text: string) {
    if (end > now && end <= now + r.leadDays * day)
      due.push({
        id,
        text: r.messages.expiry + " · " + text + " · " + date(end, zone),
      });
  }
  if (m.end) add("stamps" + m.cycle, m.end, "Stamps");
  for (const p of m.packs)
    if (status(p, now) === "Active")
      add("package" + p.key + ":" + p.end, p.end, "Renew package");
  const dates = new Map<number, number>();
  for (const l of m.lots)
    if (l.left) dates.set(l.end, (dates.get(l.end) ?? 0) + l.left);
  for (const [end, total] of dates) add("points" + end, end, total + " pts");
  const visit = m.visits.at(-1);
  if (
    !m.packs.some((p) => p.frozenAt !== undefined) &&
    visit &&
    visit.at + r.inactiveDays * day <= now
  )
    due.push({ id: "inactive" + visit.key, text: r.messages.inactive });
  return due;
}
