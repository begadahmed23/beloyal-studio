export const initialMilestone = {
  enabled: false,
  at: "5",
  label: "20%",
  reward: "20% discount",
};
export type Rule = typeof initialMilestone;
export function milestonePayload(rule: Rule) {
  return rule.enabled
    ? {
        milestoneAt: Number(rule.at),
        milestoneLabel: rule.label,
        milestoneReward: rule.reward,
      }
    : { milestoneAt: null, milestoneLabel: null, milestoneReward: null };
}
export function MilestoneFields({
  rule,
  setRule,
  target,
}: {
  rule: Rule;
  setRule: (value: Rule) => void;
  target: number;
}) {
  return (
    <fieldset className="col-span-full space-y-3 rounded-xl border border-black/15 p-4 text-sm">
      <label className="flex items-center gap-2 font-semibold">
        <input
          type="checkbox"
          checked={rule.enabled}
          onChange={(e) => setRule({ ...rule, enabled: e.target.checked })}
        />
        Milestone reward
      </label>
      {rule.enabled && (
        <>
          <p>
            Redeem once without losing stamps. Unused rewards expire on final
            redemption.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              Stamp number
              <input
                className="mt-1 block w-full rounded border p-2"
                type="number"
                min={1}
                max={target - 1}
                required
                value={rule.at}
                onChange={(e) => setRule({ ...rule, at: e.target.value })}
              />
            </label>
            <label>
              Badge (20%, FREE, 🎁)
              <input
                className="mt-1 block w-full rounded border p-2"
                required
                maxLength={4}
                value={rule.label}
                onChange={(e) =>
                  setRule({ ...rule, label: e.target.value.toUpperCase() })
                }
              />
            </label>
            <label>
              Reward
              <input
                className="mt-1 block w-full rounded border p-2"
                required
                maxLength={100}
                value={rule.reward}
                onChange={(e) => setRule({ ...rule, reward: e.target.value })}
              />
            </label>
          </div>
        </>
      )}
    </fieldset>
  );
}
