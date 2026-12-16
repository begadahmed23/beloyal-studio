"use client";
import { useState } from "react";
import { oja, type Rules } from "@/lib/hybrid/rules";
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
  packageExceptions: "Owner-only freeze and extension exceptions",
  days: "Validity (days)",
  welcomeOnJoin: "Welcome stamp at signup",
  leadDays: "Reminder lead (days)",
  inactiveDays: "Inactive after (days)",
  value: "Discount (% single / first, EGP package)",
  cost: "Points required",
  paper: "Background",
  ink: "Text",
  accent: "Accent",
};
function fields(obj: object, set: (key: string, value: unknown) => void) {
  return Object.entries(obj).map(([k, v]) => {
    const name = labels[k] || k[0].toUpperCase() + k.slice(1);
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
              <option key={t}>{t}</option>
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
  endpoint,
  demo,
}: {
  demo: boolean;
  rules: Rules;
  save: (r: Rules) => void;
  pilates: boolean;
  endpoint: string;
}) {
  const [r, set] = useState(rules),
    [platform, show] = useState("Web"),
    [now] = useState(() => Date.now());
  return (
    <div>
      <div className="line">
        <h3>Programme settings</h3>
        {pilates && (
          <button
            type="button"
            onClick={() =>
              confirm(
                "Load the OJA palette, rewards and confirmed activation rules into this draft?",
              ) && set(oja)
            }
          >
            Load OJA preset
          </button>
        )}
      </div>
      <p>
        OJA uses 30, 45 and 60 days pending calendar confirmation. Changes
        affect future transactions. Active cycles and purchased packages keep
        their original terms.
      </p>
      <div className="gridx">{fields(r, (k, v) => set({ ...r, [k]: v }))}</div>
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
                    days: r.packages.find((p) => p.sessions === 12)?.days ?? 45,
                    price: 4800,
                    paid: 4800,
                    bonus: 200,
                    points: 480,
                    start: now,
                    end:
                      now +
                      (r.packages.find((p) => p.sessions === 12)?.days ?? 45) *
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
                          [tier]: { ...r[tier], logo: (await res.json()).url },
                        });
                      else alert("Logo upload unavailable");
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
      {(["packages", "milestones", "shop", "bonuses"] as const).map((k) => (
        <details key={k}>
          <summary>
            {
              {
                packages: "Package catalogue",
                milestones: "Stamp milestones",
                shop: "Points store",
                bonuses: "Bonus eligibility",
              }[k]
            }{" "}
            · {r[k].length}
          </summary>
          {r[k].map((item, i) => (
            <div className="row" key={i}>
              {fields(item, (field, value) =>
                set({
                  ...r,
                  [k]: r[k].map((x, j) =>
                    j === i ? { ...x, [field]: value } : x,
                  ),
                }),
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              set({ ...r, [k]: [...r[k], { ...oja[k][0], enabled: false }] })
            }
          >
            Add entry
          </button>
        </details>
      ))}
      <details>
        <summary>Wallet messages</summary>
        <div className="gridx">
          {fields(r.messages, (k, v) =>
            set({ ...r, messages: { ...r.messages, [k]: v } }),
          )}
        </div>
      </details>
      <button className="active" type="button" onClick={() => save(r)}>
        Save programme
      </button>
    </div>
  );
}
