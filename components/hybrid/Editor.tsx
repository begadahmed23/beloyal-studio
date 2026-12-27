"use client";
import { NumberDraft } from "@/components/settings/NumericInput";
import { bonusTitles, bonusValue, bonusDetails } from "@/lib/hybrid/bonus";
import { useRef, useState } from "react";
import {
  oja,
  discountUnit,
  rewardTypes,
  programmeProblem,
  type Rules,
} from "@/lib/hybrid/rules";
import { empty, day } from "@/lib/hybrid/engine";
import { ClubCard } from "./Card";
const labels: Record<string, string> = {
  rate: "Points per 100 EGP",
  months: "Points lifetime (months)",
  target: "Stamp target",
  cycleDays: "Stamp validity (days)",
  firstOnVisit: "Start a new package on first attendance",
  queueOnVisit: "Start a queued package on first attendance",
  packageExceptions: "Allow staff to freeze packages and owners to extend them",
  days: "Validity (days)",
  welcomeOnJoin: "Welcome stamp at signup",
  activationMessage: "First package session",
  freezeMessage: "Package frozen",
  resumeMessage: "Package resumed",
  extendMessage: "Validity extended",
  single: "Paid single session",
  purchase: "Package purchased",
  renew: "Package renewed",
  attend: "Package session recorded",
  tier: "Membership changed",
  redeem: "Reward redeemed",
  bonus: "Bonus points earned",
  gift: "Stamp reward unlocked",
  type: "Reward type",
  stamp: "Unlock at stamp",
  price: "Price (EGP)",
  cost: "Points required",
  paper: "Background",
  ink: "Text",
  accent: "Accent",
};
function fields(obj: object, set: (key: string, value: unknown) => void) {
  const unit = discountUnit("type" in obj ? String(obj.type) : "");
  return Object.entries(obj)
    .sort(([a], [b]) => Number(a === "value") - Number(b === "value"))
    .map(([k, v]) => {
      if (k === "value" && !unit) return null;
      const name =
        k === "value"
          ? "Discount (" + unit + ")"
          : labels[k] || k[0].toUpperCase() + k.slice(1);
      if (k === "receptionDailyLimit") return null;
      if (typeof v === "object") return null;
      if (typeof v === "boolean")
        return (
          <label key={k}>
            <input
              type="checkbox"
              checked={v}
              onChange={(e) => set(k, e.target.checked)}
            />
            {name}
          </label>
        );
      if (k === "type" || k === "kind")
        return (
          <label key={k}>
            {name}
            <select value={v} onChange={(e) => set(k, e.target.value)}>
              {(k === "type"
                ? [
                    "first",
                    "package",
                    "single",
                    "socks",
                    "friend",
                    "session",
                    "gift",
                  ]
                : [
                    "first",
                    "renew",
                    "upgrade",
                    "monthly",
                    "friendVisit",
                    "friendPackage",
                  ]
              ).map((t) => (
                <option key={t} value={t}>
                  {rewardTypes[t as keyof typeof rewardTypes] ?? t}
                </option>
              ))}
            </select>
          </label>
        );
      return (
        <label key={k}>
          {name}
          {typeof v === "number" ? (
            <NumberDraft value={v} step="any" onValue={next => set(k, next)} />
          ) : (
            <input type={["paper", "ink", "accent"].includes(k) ? "color" : "text"}
              value={v} onChange={e => set(k, e.target.value)} />
          )}
        </label>
      );
    });
}
export function Editor({
  rules,
  save,
  pilates,
  studioAccess,
  standardReferralStamps,
  endpoint,
  demo,
  busy = false,
}: {
  demo: boolean;
  busy?: boolean;
  rules: Rules;
  save: (r: Rules) => void;
  pilates: boolean;
  studioAccess: boolean;
  standardReferralStamps?: boolean;
  endpoint: string;
}) {
  const [r, set] = useState(rules),
    [preset, setPreset] = useState(false),
    [error, showError] = useState(""),
    [platform, show] = useState("Web"),
    [now] = useState(() => Date.now());
  const changed = JSON.stringify(r) !== JSON.stringify(rules);
  const editor = useRef<HTMLDivElement>(null);
  function commit() {
    const invalid = editor.current?.querySelector<HTMLInputElement>("input:invalid");
    if (invalid) {
      const section = invalid.closest("details");
      if (section) section.open = true;
      invalid.reportValidity();
      return;
    }
    if (busy) return;
    const problem = programmeProblem(r);
    if (problem) {
      showError(problem);
      window.scrollTo({ top: 0 });
      return;
    }
    showError("");
    save(r);
  }
  return (
    <div ref={editor} className="programme-editor">
      <div className="line programme-intro">
        <div><h3>Loyalty programme</h3>
        <p>Standard members collect stamps. Gold members earn points on packages.</p></div>
        {error && <p role="alert">{error}</p>}
        {studioAccess &&
          pilates &&
          (preset ? (
            <div>
              Replace this draft with OJA settings?{" "}
              <button onClick={() => setPreset(false)}>Cancel</button>
              <button
                className="active"
                onClick={() => {
                  set(oja);
                  setPreset(false);
                }}
              >
                Apply
              </button>
            </div>
          ) : (
            <button onClick={() => setPreset(true)}>Load OJA preset</button>
          ))}
      </div>
      <h4>Membership rules</h4>
      {Object.entries({
        "Stamp rules": ["target", "cycleDays", "welcomeOnJoin"],
        "Points earning & expiry": ["rate", "months"],
        "Package activation": [
          "firstOnVisit",
          "queueOnVisit",
          "packageExceptions",
        ],
      }).map(([title, keys]) => (
        <details className="box" name="hybrid-editor" key={title}>
          <summary><span>{title}<em>{title==="Stamp rules" ? r.target+" stamps · "+r.cycleDays+" days" : title==="Points earning & expiry" ? r.rate+" pts per EGP 100 · "+r.months+" months" : "Start dates, renewals and exceptions"}</em></span></summary>
          <p className="programme-policy">{title === "Stamp rules" ? "Changing the target or milestones updates unfinished cycles immediately. Stamps carry forward if the target is reduced. Existing expiry dates and unlocked gifts are preserved. New validity applies to new cycles." : title === "Points earning & expiry" ? "Changes apply to newly earned points only. Existing points keep their balance and original expiry; reward prices are set in the points store." : "Activation changes apply to future package purchases. Already purchased packages keep their original terms."}</p>
          {title === "Stamp rules" && r.milestones.some(m => m.enabled && m.stamp > r.target) && <p className="programme-warning" role="alert">Move or turn off rewards above stamp {r.target} in Stamp milestones before saving.</p>}
          <div className="gridx">
            {fields(
              Object.fromEntries(keys.map((k) => [k, r[k as keyof Rules]])),
              (k, v) => set({ ...r, [k]: v }),
            )}
          </div>
        </details>
      ))}
      <h4>Packages & rewards</h4>
      {(["packages", "milestones", "shop"] as const).map((k) => (
        <details className="box" name="hybrid-editor" key={k}>
          <summary>
            {
              {
                packages: "Package catalogue",
                milestones: "Stamp milestones",
                shop: "Points store",
              }[k]
            }{" "}
            · {r[k].filter(item=>item.enabled).length} active
          </summary>
          <p className="programme-policy">{k === "packages" ? "Edits and new packages apply to future purchases only. Turn off a package to stop new sales; existing purchases stay valid." : k === "milestones" ? "New milestone rules apply to unfinished cycles. Already unlocked rewards are preserved; a reward already earned at a stamp cannot be awarded again in the same cycle. Turn off or move rewards above the target." : "Active rewards and their point prices apply to new redemptions. Previously redeemed rewards stay in history."}</p>
          {r[k].map((item, i) => (
            <details className="reward-entry" key={i} open={i >= rules[k].length ? true : undefined}>
              <summary>
                <span>
                  {"name" in item ? item.name : item.sessions + " sessions"}
                </span>
                <b>
                  {!item.enabled
                    ? "Off"
                    : "cost" in item
                      ? item.cost + " pts"
                      : "stamp" in item
                        ? "Stamp " + item.stamp
                        : item.days + " days"}
                </b>
              </summary>
              <div className="gridx">
                {fields(item, (field, value) =>
                  set({
                    ...r,
                    [k]: r[k].map((x, j) =>
                      j === i
                        ? {
                            ...x,
                            [field]: value,
                            ...(field === "type" &&
                            "type" in x &&
                            discountUnit(x.type) !== discountUnit(String(value))
                              ? { value: 0 }
                              : {}),
                          }
                        : x,
                    ),
                  }),
                )}
              </div>
              {"stamp" in item && item.enabled && item.stamp > r.target && <p className="programme-warning" role="alert">This reward is above the {r.target}-stamp target. Change its stamp or turn it off.</p>}
              {"type" in item && item.type === "friend" && (
                <p>
                  Staff apply this percentage to the friend’s first session at
                  the desk.
                </p>
              )}
            </details>
          ))}
          <button
            type="button"
            disabled={r[k].length >= (k === "packages" ? 80 : k === "milestones" ? 30 : 100)}
            onClick={() => {
              if (k === "packages") {
                const sessions = Math.min(1000, Math.max(0, ...r.packages.map(p => p.sessions)) + 1);
                set({ ...r, packages: [...r.packages, { sessions, price: r.packages.at(-1)?.price ?? 1800, days: 30, enabled: false }] });
              } else if (k === "milestones") {
                const stamp = Array.from({length: Math.min(30, Math.max(1, Math.floor(r.target)))}, (_, i) => i + 1).find(n => !r.milestones.some(m => m.enabled && m.stamp === n)) ?? Math.min(30, Math.max(1, Math.floor(r.target)));
                set({ ...r, milestones: [...r.milestones, { stamp, name: "New milestone", type: "gift", value: 0, enabled: false }] });
              } else {
                set({ ...r, shop: [...r.shop, { name: "New reward", type: "gift", value: 0, cost: 100, enabled: false }] });
              }
            }}
          >
            {k === "packages"
              ? "Add package"
              : k === "shop"
                ? "Add reward"
                : "Add milestone"}
          </button>
        </details>
      ))}
      <h4>Bonus points</h4>
      <details className="box" name="hybrid-editor">
        <summary>
          Automatic bonuses · {r.bonuses.filter((b) => b.enabled).length} on
        </summary>
        <p>
          New rules start off. Turn a rule on and save. Only new qualifying activity earns bonuses; past visits and purchases are not replayed under the new settings. Monthly bonuses pay when the threshold is reached. Bonuses can stack. Signup alone earns no points.
        </p>
        {r.bonuses.map((b, i) => {
          const update = (patch: Partial<typeof b>) =>
            set({
              ...r,
              bonuses: r.bonuses.map((x, j) =>
                j === i ? { ...x, ...patch } : x,
              ),
            });
          return (
            <details key={i} className="package-row bonus-rule" open={i>=rules.bonuses.length}>
              <summary>{bonusTitles[b.kind]} {b.kind==="monthly" && "· "+b.threshold+" sessions"} <b>{b.enabled ? bonusValue(b,standardReferralStamps) : "Off"}</b></summary>
              <div className="line">
                <span>Apply automatically</span>
                <label>
                  <input
                    type="checkbox"
                    checked={b.enabled}
                    onChange={(e) => update({ enabled: e.target.checked })}
                  />
                  {b.enabled ? "On" : "Off"}
                </label>
              </div>
              <p>{bonusDetails(b,standardReferralStamps)}</p>
              <div className="row">
                <label>
                  {standardReferralStamps && b.kind.startsWith("friend") ? "Gold bonus points" : "Bonus points"}
                  <NumberDraft
                    min={1}
                    value={b.amount}
                    onValue={next => update({ amount: next })}
                  />
                </label>
                {b.kind !== "friendVisit" && (
                  <label>
                    {b.kind === "monthly"
                      ? "Sessions this month"
                      : b.kind === "upgrade"
                        ? "Extra sessions required"
                        : standardReferralStamps && b.kind === "friendPackage" ? "Minimum package size for Gold" : "Minimum package size"}
                    <NumberDraft
                      min={1}
                      value={b.threshold}
                      onValue={next =>
                        update({ threshold: next })
                      }
                    />
                  </label>
                )}
              </div>
              <button
                onClick={() =>
                  set({ ...r, bonuses: r.bonuses.filter((_, j) => j !== i) })
                }
              >
                Remove rule
              </button>
            </details>
          );
        })}
        <label>
          Add a bonus
          <select
            value=""
            onChange={(e) => {
              const kind = e.target.value as keyof typeof bonusTitles;
              if (!kind) return;
              const threshold =
                kind === "monthly"
                  ? 1 +
                    Math.max(
                      0,
                      ...r.bonuses
                        .filter((b) => b.kind === "monthly")
                        .map((b) => b.threshold),
                    )
                  : 1;
              set({
                ...r,
                bonuses: [
                  ...r.bonuses,
                  { kind, threshold, amount: 100, enabled: false },
                ],
              });
            }}
          >
            <option value="">Choose a bonus</option>
            {Object.entries(bonusTitles)
              .filter(
                ([key]) =>
                  key === "monthly" || !r.bonuses.some((b) => b.kind === key),
              )
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
          </select>
        </label>
      </details>
      <details className="box" name="hybrid-editor">
        <summary>
          Reception bonus limit · {r.receptionDailyLimit || "Off"}
        </summary>
        <p>
          Extra points per member per day across all branches. Set to zero to
          turn off. Automatic bonuses are separate. Only owners can deduct
          points.
        </p>
        <label>
          Daily points per member
          <NumberDraft
            min={0}
            max={10000}
            value={r.receptionDailyLimit}
            onValue={next =>
              set({ ...r, receptionDailyLimit: next })
            }
          />
        </label>
      </details>
      <h4>Member updates</h4>
      <details className="box" name="hybrid-editor">
        <summary><span>Wallet messages<em>Text for purchases, visits and rewards</em></span></summary>
        <div className="gridx">
          {fields(
            {
              activationMessage: r.activationMessage,
              freezeMessage: r.freezeMessage,
              resumeMessage: r.resumeMessage,
              extendMessage: r.extendMessage,
            },
            (k, v) => set({ ...r, [k]: v }),
          )}
          {fields(
            Object.fromEntries(
              Object.entries(r.messages).filter(
                ([key]) => !["expiry", "inactive"].includes(key),
              ),
            ),
            (k, v) => set({ ...r, messages: { ...r.messages, [k]: v } }),
          )}
        </div>
      </details>
      {studioAccess && (
        <>
          {["Web", "Apple Wallet", "Google Wallet"].map((p) => (
            <button
              key={p}
              type="button"
              className={platform === p ? "active" : ""}
              onClick={() => show(p)}
            >
              {p}
            </button>
          ))}
          <div className="gridx">
            {(["standard", "gold"] as const).map((tier) => {
              const m = empty();
              m.tier = tier;
              m.stamps = Math.min(6, Math.max(0, r.target));
              m.target = r.target;
              m.milestones = r.milestones;
              m.end = now + 80 * day;
              m.lots = [
                {
                  at: now,
                  key: "sample",
                  total: 680,
                  left: 680,
                  source: "sample",
                  end: now + 365 * day,
                },
              ];
              m.packs =
                tier === "gold"
                  ? [
                      {
                        key: "preview",
                        sessions: 12,
                        days:
                          r.packages.find((p) => p.sessions === 12)?.days ?? 45,
                        price: 4800,
                        paid: 4800,
                        bonus: 200,
                        points: 480,
                        start: now,
                        end:
                          now +
                          (r.packages.find((p) => p.sessions === 12)?.days ??
                            45) *
                            day,
                        used: 4,
                        at: now,
                        enabled: true,
                        onVisit: true,
                      },
                    ]
                  : [];
              return (
                <div key={tier}>
                  <div className="row">
                    {fields(r[tier], (k, v) =>
                      set({ ...r, [tier]: { ...r[tier], [k]: v } }),
                    )}
                  </div>
                  {!demo && (
                    <label>
                      Upload logo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const data = new FormData();
                          data.set("logo", f);
                          const res = await fetch(endpoint, {
                            method: "POST",
                            body: data,
                          });
                          if (res.ok)
                            set({
                              ...r,
                              [tier]: {
                                ...r[tier],
                                logo: (await res.json()).url,
                              },
                            });
                          else showError("Logo upload unavailable");
                        }}
                      />
                    </label>
                  )}
                  <ClubCard
                    m={m}
                    r={r}
                    now={now}
                    name="Nour Hassan"
                    platform={platform}
                    token="preview"
                  />
                </div>
              );
            })}
          </div>
        </>
      )}{" "}
      <div className={changed ? "programme-save dirty" : "programme-save"}>
        <span>{changed ? "Unsaved changes" : "Up to date"}</span>
        <button className="active" type="button" disabled={!changed || busy} onClick={commit}>{busy ? "Saving…" : "Save programme"}</button>
      </div>
    </div>
  );
}
