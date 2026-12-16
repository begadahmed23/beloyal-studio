"use client";
import { useEffect, useState, useCallback } from "react";
import {
  Users,
  CalendarCheck,
  Layers,
  Wallet,
  ChevronRight,
  ScanLine,
  ArrowLeft,
} from "lucide-react";
import dynamic from "next/dynamic";
import { parseLoyaltyScan } from "@/lib/business/loyalty-scan";
import {
  available,
  occupiesSlot,
  isException,
  balance,
  day,
  local,
  status,
  type Member,
  type Entry,
} from "@/lib/hybrid/engine";
import type { Rules, Command } from "@/lib/hybrid/rules";
import { date, validity } from "@/lib/hybrid/display";
import { Editor } from "./Editor";
import "./club.css";
const SignupPoster = dynamic(
  () => import("@/components/dashboard/StoreJoinQRCodes"),
  { ssr: false },
);
const Scanner = dynamic(
  () => import("@yudiel/react-qr-scanner").then((x) => x.Scanner),
  { ssr: false },
);
type Person = { name: string; id: string; memberNumber: string; m: Member };
type Data = {
  members: Person[];
  locations: { id: string; name: string }[];
  enabled: boolean;
  rules: Rules;
  admin: boolean;
  pilates: boolean;
  version: number;
  zone: string;
  audit: Entry[];
};
function Overview({
  data: d,
  t,
  open,
}: {
  data: Data;
  t: number;
  open: (page: string, id?: string, todayOnly?: boolean) => void;
}) {
  const all = d.members.map((u) => u.m),
    packs = all.flatMap((m) => m.packs),
    visits = all.flatMap((m) => m.visits),
    history = all.flatMap((m) => m.history),
    gifts = all.flatMap((m) => m.gifts);
  const gold = all.filter((m) => m.tier === "gold").length,
    buyers = all.filter((m) => m.packs.length).length;
  const metrics = {
    Members: all.length,
    Standard: all.length - gold,
    Gold: gold,
    "Active packages": packs.filter((p) => status(p, t) === "Active").length,
    Queued: packs.filter((p) => status(p, t) === "Queued").length,
    "Awaiting activation": packs.filter(
      (p) => status(p, t) === "Awaiting activation",
    ).length,
    Frozen: packs.filter((p) => status(p, t) === "Frozen").length,
    "Expiring soon": packs.filter(
      (p) => status(p, t) === "Active" && p.end < t + d.rules.leadDays * day,
    ).length,
    "Package visits": visits.filter((v) => v.pack).length,
    Singles: visits.filter((v) => !v.pack).length,
    "Repeat visits": all.reduce(
      (n, m) => n + Math.max(0, m.visits.length - 1),
      0,
    ),
    "Converted to Gold":
      Math.round(
        (100 *
          all.filter((m) =>
            m.history.some(
              (h) => h.before === "standard" && h.after === "gold",
            ),
          ).length) /
          (all.length || 1),
      ) + "%",
    "Renewing buyers":
      Math.round(
        (100 * all.filter((m) => m.packs.length > 1).length) / (buyers || 1),
      ) + "%",
    "Revenue · EGP": history.reduce((n, h) => n + h.paid, 0),
    "Discounts · EGP": history.reduce((n, h) => n + h.discount, 0),
    "Points issued": all
      .flatMap((m) => m.lots)
      .reduce((n, l) => n + l.total, 0),
    "Points spent": gifts.reduce((n, g) => n + g.cost, 0),
    "Rewards issued": gifts.length,
    "Rewards used": gifts.filter((g) => g.used).length,
  };
  const today = local(t, d.zone);
  const recent = d.members
    .flatMap((person) => person.m.visits.map((v) => ({ ...v, person })))
    .sort((a, b) => b.at - a.at)
    .slice(0, 5);
  const cards = [
    {
      label: "Members",
      value: metrics.Members,
      detail: metrics.Standard + " Standard · " + gold + " Gold",
      icon: Users,
      page: "Members",
    },
    {
      label: "Visits today",
      value: visits.filter((v) => v.date === today).length,
      detail: visits.length + " all time",
      icon: CalendarCheck,
      page: "Attendance",
    },
    {
      label: "Active packages",
      value: metrics["Active packages"],
      detail: metrics["Expiring soon"] + " expiring soon",
      icon: Layers,
      page: "Packages",
    },
    {
      label: "Revenue · EGP",
      value: metrics["Revenue · EGP"],
      detail: "All time",
      icon: Wallet,
      page: "Activity",
    },
  ];
  const groups: [string, (keyof typeof metrics)[]][] = [
    [
      "Membership",
      [
        "Converted to Gold",
        "Renewing buyers",
        "Repeat visits",
        "Package visits",
        "Singles",
      ],
    ],
    ["Packages", ["Awaiting activation", "Queued", "Frozen", "Expiring soon"]],
    [
      "Loyalty",
      [
        "Points issued",
        "Points spent",
        "Rewards issued",
        "Rewards used",
        "Discounts · EGP",
      ],
    ],
  ];
  return (
    <>
      <div className="highlights">
        {cards.map(({ label, value, detail, icon: Icon, page }) => (
          <button
            key={label}
            onClick={() => open(page, "", page === "Attendance")}
          >
            <span className="line">
              <Icon size={18} />
              <ChevronRight size={16} />
            </span>
            {label}
            <b>{value.toLocaleString("en-US")}</b>
            <span>{detail}</span>
          </button>
        ))}
      </div>
      <section className="box">
        <div className="line">
          <h3>Recent visits</h3>
          <button className="quiet" onClick={() => open("Attendance")}>
            View attendance
          </button>
        </div>
        {!recent.length && (
          <p>Visits will appear here after the first check-in.</p>
        )}
        {recent.map((v) => (
          <button
            className="member-row"
            key={v.key}
            onClick={() => open("Members", v.person.id)}
          >
            <span>
              <b>{v.person.name}</b>
              <span>{v.pack ? "Package" : "Single"} session</span>
            </span>
            <span>
              {v.date === today ? "Today" : date(v.at, d.zone)} ·{" "}
              {new Date(v.at).toLocaleTimeString("en-GB", {
                timeZone: d.zone,
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </section>
      <details className="box">
        <summary>More insights</summary>
        <div className="gridx">
          {groups.map(([title, keys]) => (
            <div key={title}>
              <h3>{title}</h3>
              {keys.map((k) => (
                <p className="line" key={k}>
                  {k}
                  <b>{metrics[k].toLocaleString("en-US")}</b>
                </p>
              ))}
            </div>
          ))}
        </div>
      </details>
    </>
  );
}
export default function Hybrid({
  studio,
  scanner = false,
  transport,
}: {
  studio?: string;
  scanner?: boolean;
  transport?: typeof fetch;
}) {
  const [data, set] = useState<Data>(),
    [token, scan] = useState(""),
    [camera, open] = useState(false),
    [query, search] = useState(""),
    [selected, pick] = useState(""),
    [branch, choose] = useState(""),
    [tab, go] = useState(
      studio ? "Settings" : scanner ? "Reception" : "Overview",
    ),
    [note, tell] = useState(""),
    [busy, wait] = useState(false),
    [filter, filterBy] = useState(""),
    [period, range] = useState("Month"),
    [t, time] = useState(0);
  const request = transport ?? fetch;
  const endpoint =
    "/api/hybrid" + (studio ? "?studio=" + encodeURIComponent(studio) : "");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const res = await request(endpoint, {
        signal,
        headers: { "x-member": token },
      });
      const d = await res.json();
      if (!res.ok) {
        tell(d.error || "Access unavailable");
        set(undefined);
        return;
      }
      set(d);
      time(Date.now());
      choose((b) => b || d.locations[0]?.id || "");
      if (token) pick(d.members[0]?.id);
    },
    [endpoint, token, request],
  );
  useEffect(() => {
    const a = new AbortController();
    void Promise.resolve()
      .then(() => load(a.signal))
      .catch(() => {
        if (!a.signal.aborted) tell("Refresh to reconnect");
      });
    return () => a.abort();
  }, [load]);
  async function submit(body: object) {
    if (busy) return;
    wait(true);
    try {
      const res = await request(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-member": token },
        body: JSON.stringify({ ...body, version: data?.version }),
      });
      const result = await res.json();
      tell(res.ok ? "Saved successfully" : result.error || "Unable to save");
      if (res.ok || res.status === 409) await load();
    } catch {
      tell("Check history before retrying.");
    } finally {
      wait(false);
    }
  }
  function scanned(value: string) {
    const code = parseLoyaltyScan(value);
    if (code?.kind !== "member") {
      tell("Scan a membership QR");
      return;
    }
    open(false);
    tell("");
    pick("");
    set(undefined);
    if (token === code.token) void load();
    else scan(code.token);
  }
  const d = data,
    r = d?.rules,
    u = d?.members.find((x) => x.id === selected);
  const matches =
    tab === "Members" && !u
      ? (d?.members.filter(
          (x) =>
            (!filter || x.m.tier === filter) &&
            (x.name + " " + x.memberNumber)
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        ) ?? [])
      : [];
  const nav = scanner
    ? ["Reception"]
    : studio
      ? ["Settings"]
      : [
          "Overview",
          "Members",
          "Packages",
          "Attendance",
          "Rewards",
          ...(!transport ? ["Join QR"] : []),
          "Campaigns",
          "Activity",
          "Settings",
        ];
  const today = d ? local(t, d.zone) : "";
  function navigate(page: string, id = "", todayOnly = false) {
    go(page);
    pick(id);
    tell("");
    if (page === "Attendance") range(todayOnly ? "Day" : "Month");
    window.scrollTo({ top: 0 });
  }
  return (
    <div className="hy">
      <div className="line">
        <div
          className={!studio && !scanner && !u ? "overview-title" : undefined}
        >
          <small>BeLoyal / {scanner ? "Reception" : "Hybrid loyalty"}</small>
          <h2>{u && !scanner ? "Member details" : tab}</h2>
        </div>
        {!studio && !scanner && !transport && (
          <div className="line">
            <a href="/dashboard/settings">Staff & stores</a>
            <a className="scan" href="/dashboard/scanner">
              <ScanLine size={16} /> Scan QR
            </a>
          </div>
        )}
      </div>
      {!studio && !scanner && (
        <nav aria-label="Hybrid loyalty">
          {nav.map((n) => (
            <button
              type="button"
              key={n}
              aria-current={tab === n ? "page" : undefined}
              className={n === tab ? "active" : ""}
              onClick={() => navigate(n)}
            >
              {n}
            </button>
          ))}
          <select
            aria-label="Dashboard section"
            value={tab}
            onChange={(e) => navigate(e.target.value)}
          >
            {nav.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </nav>
      )}
      {scanner && (
        <div className="box">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              scanned(String(new FormData(e.currentTarget).get("qr")));
              e.currentTarget.reset();
            }}
          >
            <input
              name="qr"
              aria-label="Scan member"
              placeholder="Scan membership QR and press Enter"
            />
          </form>
          {!transport && (
            <button onClick={() => open(!camera)}>
              {camera ? "Close" : "Open camera"}
            </button>
          )}
          <button
            onClick={() => {
              scan("");
              pick("");
              tell("");
              set(undefined);
              if (!token) void load();
            }}
          >
            Clear member
          </button>
          {camera && <Scanner onScan={(codes) => scanned(codes[0].rawValue)} />}
        </div>
      )}
      {note && (
        <p role="status" className="box">
          {note}
        </p>
      )}
      {d && r && (
        <>
          {!d.enabled && <p>Review only · Transactions are locked.</p>}
          {tab === "Join QR" && <SignupPoster />}
          {tab === "Overview" && <Overview data={d} t={t} open={navigate} />}
          {tab === "Settings" && d.admin && (
            <Editor
              demo={!!transport}
              key={d.version}
              rules={r}
              save={(rules) => submit({ action: "save", rules })}
              pilates={d.pilates}
              endpoint={endpoint}
            />
          )}
          {tab === "Members" && !u && (
            <div className="box">
              <div className="filters">
                <input
                  placeholder="Search name or member number"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select
                  aria-label="Membership"
                  onChange={(e) => filterBy(e.target.value)}
                  value={filter}
                >
                  <option value="">Both tiers</option>
                  <option value="standard">{r.standard.title}</option>
                  <option value="gold">{r.gold.title}</option>
                </select>
              </div>
              {matches.map((x) => (
                <button
                  className="member-row"
                  key={x.id}
                  onClick={() => navigate("Members", x.id)}
                >
                  <span>
                    <b>{x.name}</b>
                    <span>{r[x.m.tier].title}</span>
                  </span>
                  <span>
                    {x.m.stamps} stamps · {balance(x.m, t)} pts
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
              {!matches.length && (
                <p>
                  {d.members.length
                    ? "No matching members. Try another name or tier."
                    : "No members yet."}
                </p>
              )}
            </div>
          )}
          {tab === "Packages" && (
            <>
              <button onClick={() => go("Settings")}>Edit catalogue</button>
              {d.members.map((x) =>
                x.m.packs.map((p, i) => (
                  <div key={p.key} className="box">
                    {x.name} · {status(p, t)} · {p.sessions - p.used}/
                    {p.sessions} left · {validity(p, d.zone)} ·{" "}
                    {i ? "Renewal" : "First purchase"} · EGP {p.paid}
                    <button
                      onClick={() => {
                        navigate("Members", x.id);
                      }}
                    >
                      Manage member
                    </button>
                  </div>
                )),
              )}
            </>
          )}
          {tab === "Attendance" && (
            <>
              {["Day", "Week", "Month"].map((p) => (
                <button
                  key={p}
                  className={period === p ? "active" : ""}
                  onClick={() => range(p)}
                >
                  {p}
                </button>
              ))}
              {(() => {
                const visits = d.members
                  .flatMap((x) => x.m.visits.map((v) => ({ ...v, x })))
                  .filter((v) =>
                    period === "Day"
                      ? v.date === today
                      : period === "Week"
                        ? v.date >= local(t - 6 * day, d.zone)
                        : v.date.startsWith(today.slice(0, 7)),
                  );
                return (
                  <>
                    <p>
                      {new Set(visits.map((v) => v.x.id)).size} members ·{" "}
                      {visits.length} visits ·{" "}
                      {visits.filter((v) => v.pack).length} package ·{" "}
                      {visits.filter((v) => !v.pack).length} singles
                    </p>
                    {visits.map((v) => (
                      <div key={v.key} className="box">
                        {v.date} · {v.x.name} · {v.pack ? "Package" : "Single"}{" "}
                        · {v.x.m.history.find((h) => h.key === v.key)?.actor}
                      </div>
                    ))}
                  </>
                );
              })()}
            </>
          )}
          {tab === "Rewards" && (
            <>
              <button onClick={() => go("Settings")}>
                Edit rewards & bonuses
              </button>
              {[
                ...new Set(
                  d.members.flatMap((x) => x.m.gifts.map((g) => g.name)),
                ),
              ].map((n) => {
                const list = d.members.flatMap((x) =>
                  x.m.gifts.filter((g) => g.name === n),
                );
                return (
                  <p className="box" key={n}>
                    {n} · {list.length} issued ·{" "}
                    {list.filter((g) => g.used).length} redeemed
                  </p>
                );
              })}
            </>
          )}
          {tab === "Activity" &&
            [...d.audit].reverse().map((e) => (
              <div className="box" key={e.key}>
                {new Date(e.at).toLocaleString("en-GB", { timeZone: d.zone })} ·{" "}
                <span title={e.actor}>{e.actor.split(" · ")[0]}</span> ·{" "}
                {d.locations.find((l) => l.id === e.branch)?.name || e.branch} ·{" "}
                {d.members.find((x) => x.id === e.who)?.name} · {e.op.kind}{" "}
                {e.op.tier} {e.op.reason} ·{" "}
                {d.members
                  .find((x) => x.id === e.who)
                  ?.m.history.filter((h) => h.key === e.key && h.paid !== 0)
                  .map((h) => (
                    <b key={h.key}>EGP {h.paid.toLocaleString("en-US")} </b>
                  ))}
                <Adjustment
                  h={d.members
                    .find((x) => x.id === e.who)
                    ?.m.history.find((h) => h.key === e.key)}
                  zone={d.zone}
                />
                {
                  d.members
                    .find((x) => x.id === e.who)
                    ?.m.history.find((h) => h.key === e.key)?.after
                }
              </div>
            ))}
          {tab === "Campaigns" && (
            <>
              <p>Upcoming reminders · next {r.leadDays} days</p>
              {d.members.map((x) => {
                const m = x.m,
                  soon = (end: number) =>
                    end > t && end <= t + r.leadDays * day;
                return (
                  <div key={x.id} className="box">
                    {x.name} ·{" "}
                    {[
                      m.packs.some(
                        (p) => status(p, t) === "Active" && soon(p.end),
                      ) && "Package renewal",
                      m.lots.some((l) => l.left && soon(l.end)) &&
                        "Points expiry",
                      soon(m.end) && "Stamp expiry",
                      !m.packs.some((p) => p.frozenAt !== undefined) &&
                        (m.visits.at(-1)?.at ?? t) < t - r.inactiveDays * day &&
                        "Inactive",
                    ]
                      .filter(Boolean)
                      .join(" · ") || "No reminder"}
                  </div>
                );
              })}
              {!transport && (
                <a href="/dashboard/campaigns">Reward announcements</a>
              )}
            </>
          )}
          {u && (
            <>
              {!scanner && (
                <button className="quiet" onClick={() => navigate("Members")}>
                  <ArrowLeft size={15} /> All members
                </button>
              )}
              <label hidden={d.locations.length === 1}>
                Branch
                <select value={branch} onChange={(e) => choose(e.target.value)}>
                  {d.locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              <Checkout
                key={u.id + d.version}
                u={u}
                d={d}
                t={t}
                busy={busy || !d.enabled || !branch}
                post={(op, code) =>
                  submit({
                    code,
                    action: "post",
                    op,
                    branch,
                    key: crypto.randomUUID(),
                    id: u.id,
                    confirmed: true,
                  })
                }
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
function centerForm(node: HTMLFormElement | null) {
  node?.scrollIntoView({ block: "center" });
}
function Checkout({
  u,
  d,
  t,
  busy,
  post,
}: {
  u: Person;
  d: Data;
  t: number;
  busy: boolean;
  post: (op: Partial<Command>, code?: string) => void;
}) {
  const { m } = u,
    r = d.rules,
    active = m.packs.find((p) => occupiesSlot(p, t)),
    queued = m.packs.find((p) => !p.start),
    pack = active ?? queued;
  const [gifts, select] = useState<string[]>([]),
    [shop, buy] = useState<number[]>([]),
    [price, amount] = useState(""),
    [discount, cut] = useState(""),
    [index, change] = useState(r.packages.findIndex((p) => p.enabled)),
    [reason, explain] = useState(""),
    [action, adjust] = useState<"Freeze" | "Resume" | "Extend" | null>(null),
    [code, refer] = useState("");
  function send(op: Partial<Command>, title: string) {
    const repeat =
      ["attend", "single"].includes(op.kind!) &&
      m.visits.some((v) => v.date === local(t, d.zone));
    if (repeat && !confirm("Another session today?")) return;
    if (confirm(u.name + " · " + title + "?")) {
      const c =
        op.shop?.length || op.gifts?.length
          ? prompt("Enter the redemption code on the member’s web card")
          : undefined;
      if (c !== null) post({ ...op, repeat }, c);
    }
  }
  function checkout(kind: "purchase" | "single" | "redeem") {
    const base =
      kind === "purchase"
        ? r.packages[index].price
        : kind === "single"
          ? Number(price)
          : 0;
    const list = [
      ...m.gifts.filter((g) => gifts.includes(g.key)),
      ...shop.map((i) => r.shop[i]),
    ];
    const total =
      base -
      Number(discount) -
      list.reduce(
        (n, g) =>
          n +
          (g.type === "package"
            ? g.value
            : ["first", "single"].includes(g.type)
              ? Math.round((base * g.value) / 100)
              : 0),
        0,
      );
    send(
      {
        kind,
        price: kind === "single" ? base : undefined,
        index: kind === "purchase" ? index : undefined,
        discount: Number(discount),
        gifts,
        shop,
      },
      (kind === "purchase"
        ? r.packages[index].sessions +
          " sessions · " +
          r.packages[index].days +
          " days" +
          ((active ? r.queueOnVisit : r.firstOnVisit)
            ? " from first session"
            : "")
        : kind) +
        " · EGP " +
        total +
        " · " +
        shop.reduce((n, i) => n + r.shop[i].cost, 0) +
        " points spent · " +
        list.map((g) => g.name).join(", "),
    );
  }
  return (
    <div className="box">
      <small>
        {r[m.tier].title} · {u.memberNumber}
      </small>
      <h3>{u.name}</h3>
      <p>
        {m.stamps} stamps · {balance(m, t)} points ·{" "}
        {
          m.visits.filter(
            (v) => v.pack && v.date.startsWith(local(t, d.zone).slice(0, 7)),
          ).length
        }{" "}
        package visits this month
      </p>
      {[active, queued].map(
        (p) =>
          p && (
            <div key={p.key} className="package-row line">
              <div>
                <b>
                  {status(p, t)} · {p.sessions - p.used} of {p.sessions} left
                </b>
                <div>{validity(p, d.zone)}</div>
              </div>
              {d.admin &&
                p === active &&
                (r.packageExceptions || p.frozenAt !== undefined) && (
                  <div>
                    <button
                      disabled={busy}
                      onClick={() =>
                        adjust(p.frozenAt !== undefined ? "Resume" : "Freeze")
                      }
                    >
                      {p.frozenAt !== undefined ? "Resume" : "Freeze"}
                    </button>
                    {r.packageExceptions && (
                      <button
                        className="quiet"
                        disabled={busy}
                        onClick={() => adjust("Extend")}
                      >
                        Extend
                      </button>
                    )}
                  </div>
                )}
            </div>
          ),
      )}
      {d.admin && active && action && (
        <form
          className="package-row"
          ref={centerForm}
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            const reason = String(fields.get("reason")).trim();
            if (!reason) return;
            post({
              kind:
                action === "Freeze"
                  ? "freeze"
                  : action === "Resume"
                    ? "resume"
                    : "extend",
              target: active.key,
              reason,
              ...(action === "Extend"
                ? { days: Number(fields.get("days")) }
                : {}),
            });
          }}
          key={action}
        >
          {action === "Extend" && (
            <label>
              Extra days
              <input name="days" type="number" min={1} max={1095} required />
            </label>
          )}
          <label>
            Reason for {action.toLowerCase()}
            <input name="reason" required maxLength={100} pattern=".*\S.*" />
          </label>
          <button className="active" disabled={busy}>
            {action} package
          </button>
          <button type="button" disabled={busy} onClick={() => adjust(null)}>
            Cancel
          </button>
        </form>
      )}
      <button
        disabled={!pack || pack.frozenAt !== undefined || busy}
        className="active"
        onClick={() =>
          send(
            { kind: "attend", target: pack?.key },
            pack && !pack.start
              ? "Start " +
                  pack.days +
                  " days of validity and record the first session"
              : "Record Package Session",
          )
        }
      >
        Record Package Session
      </button>
      <button
        disabled={busy}
        onClick={() =>
          send(
            { kind: "tier", tier: m.tier === "gold" ? "standard" : "gold" },
            "Switch membership",
          )
        }
      >
        Switch to {m.tier === "gold" ? r.standard.title : r.gold.title}
      </button>
      <h3>Available rewards</h3>
      {available(m, t).map((g) => (
        <label key={g.key}>
          <input
            type="checkbox"
            checked={gifts.includes(g.key)}
            onChange={(e) =>
              select(
                e.target.checked
                  ? [...gifts, g.key]
                  : gifts.filter((k) => k !== g.key),
              )
            }
          />
          {g.name} · {date(g.end, d.zone)}
        </label>
      ))}
      <details>
        <summary>Spend points · {shop.length} selected</summary>
        {r.shop.map(
          (s, i) =>
            s.enabled && (
              <label key={i}>
                <input
                  type="checkbox"
                  disabled={s.cost > balance(m, t)}
                  checked={shop.includes(i)}
                  onChange={(e) =>
                    buy(
                      e.target.checked
                        ? [...shop, i]
                        : shop.filter((k) => k !== i),
                    )
                  }
                />
                {s.name} · {s.cost} pts
              </label>
            ),
        )}
      </details>
      <button
        disabled={busy || !(shop.length + gifts.length)}
        onClick={() => checkout("redeem")}
      >
        Redeem gift
      </button>
      <p>Apply selected discounts with the matching purchase below.</p>
      <label>
        Additional discount · EGP
        <input
          type="number"
          min="0"
          value={discount}
          onChange={(e) => cut(e.target.value)}
        />
      </label>
      <div className="gridx">
        <div>
          <label>
            Single price · EGP
            <input
              type="number"
              min="1"
              value={price}
              onChange={(e) => amount(e.target.value)}
            />
          </label>
          <button disabled={busy || !price} onClick={() => checkout("single")}>
            Record Single Session
          </button>
        </div>
        <div>
          <label>
            Package
            <select
              value={index}
              onChange={(e) => change(Number(e.target.value))}
            >
              {r.packages.map(
                (p, i) =>
                  p.enabled && (
                    <option key={i} value={i}>
                      {p.sessions} sessions · {p.days} days · EGP {p.price}
                    </option>
                  ),
              )}
            </select>
          </label>
          <button
            disabled={busy || !!queued || index < 0}
            onClick={() => checkout("purchase")}
          >
            {m.packs.length ? "Renew" : "Purchase"} package
          </button>
        </div>
      </div>
      <details>
        <summary>Referrals</summary>
        <p>
          Referred by{" "}
          {d.members.find((x) => x.id === m.ref)?.name ||
            (m.ref ? "Member" : "—")}
        </p>
        {d.members
          .filter((x) => x.m.ref === u.id)
          .map((x) => (
            <p key={x.id}>{x.name}</p>
          ))}
        {!m.ref && (
          <>
            <input
              placeholder="Referrer number"
              value={code}
              onChange={(e) => refer(e.target.value)}
            />
            <button
              disabled={busy}
              onClick={() =>
                send({ kind: "refer", target: code }, "Link referral")
              }
            >
              Link referral
            </button>
          </>
        )}
      </details>
      {d.admin && m.history.some((h) => isException(h.kind)) && (
        <details>
          <summary>Package adjustment history</summary>
          {m.history
            .filter((h) => isException(h.kind))
            .reverse()
            .map((h) => (
              <section key={h.key} className="exception-log">
                <small>
                  {h.kind} · {m.packs.find((p) => p.key === h.pack)?.sessions}{" "}
                  sessions
                </small>
                <strong>{h.reason}</strong>
                <div title={h.actor}>
                  {h.actor.split(" · ")[0]} ·{" "}
                  {new Date(h.at).toLocaleString("en-GB", { timeZone: d.zone })}
                </div>
                <Adjustment h={h} zone={d.zone} />
              </section>
            ))}
        </details>
      )}
      <details>
        <summary>History & corrections</summary>
        {d.audit
          .filter((e) => e.who === u.id && e.op.kind === "reverse")
          .map((e) => (
            <p key={e.key}>
              Reversed {d.audit.find((a) => a.key === e.op.target)?.op.kind} ·{" "}
              {e.op.reason} · {date(e.at, d.zone)}
            </p>
          ))}
        {m.packs.map((p) => (
          <p key={p.key}>
            {status(p, t)} · {p.used}/{p.sessions} used · EGP {p.paid} of{" "}
            {p.price} · {p.points}+{p.bonus} pts
          </p>
        ))}
        {m.lots.map((l) => (
          <p key={l.key}>
            {l.source} · {l.left}/{l.total} pts · {date(l.end, d.zone)}
          </p>
        ))}
        {m.gifts.map((g) => (
          <p key={g.key}>
            {g.name} ·{" "}
            {g.used
              ? "Redeemed"
              : available(m, t).includes(g)
                ? "Available"
                : "Expired / ineligible"}
          </p>
        ))}
        {d.admin && (
          <>
            <input
              placeholder="Correction reason"
              value={reason}
              onChange={(e) => explain(e.target.value)}
            />
            <button
              disabled={busy || !reason}
              onClick={() =>
                send(
                  {
                    kind: "adjust",
                    amount: Number(prompt("Signed adjustment in points")),
                    reason,
                  },
                  "Adjust points",
                )
              }
            >
              Adjust points
            </button>
          </>
        )}
        {[...m.history].reverse().map((h) => (
          <p key={h.key}>
            {date(h.at, d.zone)} · {h.kind} · {h.actor.split(" · ")[0]} ·{" "}
            {h.before} → {h.after} · EGP {h.paid} · {h.reason}
            {d.admin &&
              !isException(h.kind) &&
              !["join", "reverse", "notice"].includes(h.kind) &&
              !h.kind.startsWith("Reversed") && (
                <button
                  disabled={busy || !reason}
                  onClick={() =>
                    send(
                      { kind: "reverse", target: h.key, reason },
                      "Reverse " + h.kind,
                    )
                  }
                >
                  Reverse
                </button>
              )}
          </p>
        ))}
      </details>
    </div>
  );
}

function Adjustment({
  h,
  zone,
}: {
  h?: Member["history"][number];
  zone: string;
}) {
  if (!h?.originalEnd || !h.adjustedEnd) return null;
  const stamp = (t: number) =>
    new Date(t).toLocaleString("en-GB", { timeZone: zone });
  return (
    <span>
      {h.kind === "freeze"
        ? "Expiry paused · " + stamp(h.originalEnd)
        : "Expiry " + stamp(h.originalEnd) + " → " + stamp(h.adjustedEnd)}
    </span>
  );
}
