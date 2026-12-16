"use client";
import { bonusTitles, condition } from "@/lib/hybrid/bonus";
import { useState } from "react";
import {
  oja,
  discountUnit,
  rewardTypes,
  validDiscounts,
  type Rules,
} from "@/lib/hybrid/rules";
import { empty, day } from "@/lib/hybrid/engine";
import { ClubCard } from "./Card";
const labels: Record<string, string> = {
  rate: "Points per 100 EGP",
  pointValue: "Value per point (EGP)",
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
          <input
            type={
              typeof v === "number"
                ? "number"
                : ["paper", "ink", "accent"].includes(k)
                  ? "color"
                  : "text"
            }
            value={v}
            onChange={(e) =>
              set(
                k,
                typeof v === "number" ? Number(e.target.value) : e.target.value,
              )
            }
          />
        </label>
      );
    });
}
export function Editor({
  rules,
  save,
  pilates,
  studioAccess,
  endpoint,
  demo,
}: {
  demo: boolean;
  rules: Rules;
  save: (r: Rules) => void;
  pilates: boolean;
  studioAccess: boolean;
  endpoint: string;
}) {
  const [r, set] = useState(rules),
    [preset, setPreset] = useState(false),
    [error, showError] = useState(""),
    [platform, show] = useState("Web"),
    [now] = useState(() => Date.now());
  function commit() {
    if (!validDiscounts(r)) {
      showError(
        "Check reward discounts. Enter a positive EGP amount or 1–100% (up to 99% for a paid single).",
      );
      window.scrollTo({ top: 0 });
      return;
    }
    showError("");
    save(r);
  }
  return (
    <div>
      <div className="line">
        <h3>Programme settings</h3>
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
          <input
            type="number"
            min={0}
            max={10000}
            value={r.receptionDailyLimit}
            onChange={(e) =>
              set({ ...r, receptionDailyLimit: Number(e.target.value) })
            }
          />
        </label>
        <button className="active" type="button" onClick={commit}>
          Save programme
        </button>
      </details>
      <details className="box" name="hybrid-editor">
        <summary>
          Automatic bonuses · {r.bonuses.filter((b) => b.enabled).length} on
        </summary>
        <p>
          Members earn {r.rate} points per EGP 100 of the original price.
          Bonuses below stack. No manual entry is needed.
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
            <div key={i} className="package-row">
              <div className="line">
                <b>
                  {bonusTitles[b.kind]}{" "}
                  {b.kind === "monthly" && "· " + b.threshold + " sessions"}
                </b>
                <label>
                  <input
                    type="checkbox"
                    checked={b.enabled}
                    onChange={(e) => update({ enabled: e.target.checked })}
                  />
                  {b.enabled ? "On" : "Off"}
                </label>
              </div>
              <p>{condition(b)}</p>
              <div className="row">
                <label>
                  Bonus points
                  <input
                    type="number"
                    min={1}
                    value={b.amount || ""}
                    onChange={(e) => update({ amount: Number(e.target.value) })}
                  />
                </label>
                {b.kind !== "friendVisit" && (
                  <label>
                    {b.kind === "monthly"
                      ? "Sessions this month"
                      : b.kind === "upgrade"
                        ? "Extra sessions required"
                        : "Minimum package size"}
                    <input
                      type="number"
                      min={1}
                      value={b.threshold || ""}
                      onChange={(e) =>
                        update({ threshold: Number(e.target.value) })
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
            </div>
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
        <button className="active" type="button" onClick={commit}>
          Save programme
        </button>
      </details>
      {Object.entries({
        "Stamp rules": ["target", "cycleDays", "welcomeOnJoin"],
        "Points earning & expiry": ["rate", "months", "pointValue"],
        "Package activation": [
          "firstOnVisit",
          "queueOnVisit",
          "packageExceptions",
        ],
      }).map(([title, keys]) => (
        <details className="box" name="hybrid-editor" key={title}>
          <summary>{title}</summary>
          <div className="gridx">
            {fields(
              Object.fromEntries(keys.map((k) => [k, r[k as keyof Rules]])),
              (k, v) => set({ ...r, [k]: v }),
            )}
          </div>
        </details>
      ))}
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
              m.stamps = 6;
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
            · {r[k].length}
          </summary>
          {r[k].map((item, i) => (
            <details className="reward-entry" key={i}>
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
            onClick={() =>
              set({ ...r, [k]: [...r[k], { ...oja[k][0], enabled: false }] })
            }
          >
            {k === "packages"
              ? "Add package"
              : k === "shop"
                ? "Add reward"
                : "Add milestone"}
          </button>
        </details>
      ))}
      <details className="box" name="hybrid-editor">
        <summary>Wallet messages</summary>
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
      <button className="active" type="button" onClick={commit}>
        Save programme
      </button>
    </div>
  );
}
