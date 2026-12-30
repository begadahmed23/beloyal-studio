"use client";
import { NoticePopup } from "@/components/ui/ActionPopup";
import { Revenue } from "./Revenue";
import { customerCsv, packageFilter, salesSummary } from "@/lib/hybrid/reporting";
import NewCustomerDialog from "@/components/customers/NewCustomerDialog";
import { GiftPopup } from "./StampGift";
import { requiresRewardCode, rewardScan, rewardTask as usage } from "@/lib/hybrid/reward-scan";
import { useRef, useEffect, useState, useCallback } from "react";
import {
  Users,
  CalendarCheck,
  Layers,
  Wallet,
  Download,
  ChevronRight,
  ArrowLeft,
  Gift,
  Stamp,
  BadgePlus,
  LoaderCircle,
} from "lucide-react";
import dynamic from "next/dynamic";
import { parseLoyaltyScan } from "@/lib/business/loyalty-scan";
import {
  available,
  packageEarnings,
  receptionRemaining,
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
import { date, validity, stampRewardProgress } from "@/lib/hybrid/display";
import { ReferralField } from "./ReferralField";
import { referralTarget } from "@/lib/hybrid/referral";
import { pointSource, bonusTitles, bonusValue, bonusDetails, standardReferral, condition } from "@/lib/hybrid/bonus";

import "./club.css";
const Editor = dynamic(() => import("./Editor").then(m => m.Editor));
const BranchSignup = dynamic(() => import("@/components/dashboard/JoinQRCode"), { ssr: false });
const SignupPoster = dynamic(
  () => import("@/components/dashboard/StoreJoinQRCodes"),
  { ssr: false },
);
const Scanner = dynamic(
  () => import("@yudiel/react-qr-scanner").then((x) => x.Scanner),
  { ssr: false },
);
type Person = {
  updatedAt?: string;
  createdAt?: string;
  phone?: string;
  instagram?: string;
  name: string;
  id: string;
  memberNumber: string;
  m: Member;
};
type Data = {
  standardReferralStamps?: boolean;
  rewardIndex?: number;
  members: Person[];
  archivedSales?: Member["history"];
  locations: { id: string; name: string }[];
  enabled: boolean;
  rules: Rules;
  admin: boolean;
  manageMembers?: boolean;
  pilates: boolean;
  version: number;
  zone: string;
  audit: (Omit<Entry, "r"> & { rate?: number })[];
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
    history = all.flatMap((m) => m.history).concat(d.archivedSales ?? []),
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
      page: "Revenue",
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
      <Revenue history={history} now={t} zone={d.zone} locations={d.locations} compact open={() => open("Revenue")} />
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
  directory = false,
  scanner = false,
  phone = false,
  initial = "Overview",
  transport,
}: {
  studio?: string;
  directory?: boolean;
  scanner?: boolean;
  phone?: boolean;
  initial?: string;
  transport?: typeof fetch;
}) {
  const [data, set] = useState<Data>(),
    [unlocked, setUnlocked] = useState(""),
    [token, scan] = useState(""),
    [sort, order] = useState("joined"),
    [query, search] = useState(""),
    [selected, pick] = useState(""),
    [branch, choose] = useState(""),
    [tab, go] = useState(studio ? "Settings" : scanner ? "Reception" : initial),
    [note, tell] = useState(""),
    [busy, wait] = useState(false),
    [saving, setSaving] = useState("Saving changes…"),
    [filter, filterBy] = useState(""),
    [packageStatus, setPackageStatus] = useState(""),
    [period, range] = useState("Month"),
    [t, time] = useState(0);
  const [addingMember, setAddingMember] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  const request = transport ?? fetch;
  const endpoint =
    "/api/hybrid" + (studio ? "?studio=" + encodeURIComponent(studio) :
      directory ? "?view=directory" : initial === "Settings" && !transport ? "?view=settings" : "");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const res = await request(endpoint, {
        signal,
        headers: { "x-member": token },
      });
      const d = await res.json();
      if (signal?.aborted) return;
      if (!res.ok) {
        tell(d.error || "Access unavailable");
        set(undefined);
        return;
      }
      if (
        initial === "Members" && !directory &&
        !scanner &&
        !transport &&
        !signal?.aborted &&
        signal
      ) {
        const q = new URLSearchParams(location.search),
          page = q.get("section") || "Members";
        if (
          ["Members", "Packages", "Attendance", "Rewards", "Activity", "Revenue"].includes(
            page,
          )
        )
          go(page);
        if (page === "Attendance")
          range(q.get("today") === "1" ? "Day" : "Month");
        pick(q.get("member") || "");
      }
      set(d);
      time(Date.now());
      choose((b) => b || d.locations[0]?.id || "");
      if (token) pick(d.members[0]?.id);
      return d as Data;
    },
    [endpoint, token, request, initial, scanner, transport, directory],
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
  async function refreshMembers(id = selected) {
    if (inFlight.current) return;
    inFlight.current = true;
    wait(true);
    setSaving("Refreshing members…");
    try {
      const latest = await load();
      if (!latest) return;
      if (id && !latest.members.some(x => x.id === id)) {
        pick("");
        tell("Member no longer available");
      } else tell(id === selected ? "Member details updated" : "");
    } catch {
      tell("Could not refresh. Check your connection.");
    } finally {
      inFlight.current = false;
      wait(false);
    }
  }
  async function deleteMember(member: Person) {
    if (inFlight.current || !data) return;
    inFlight.current = true;
    wait(true);
    setSaving("Checking member…");
    try {
      const latest = await load();
      if (!latest) return;
      const current = latest.members.find(x => x.id === member.id);
      if (!current) {
        pick("");
        tell("Member already removed");
        return;
      }
      if (!current.updatedAt || current.updatedAt !== member.updatedAt ||
          current.memberNumber !== member.memberNumber || current.name !== member.name ||
          current.m.history.length !== member.m.history.length) {
        setDeleteError("Member details changed. Review the updated profile before deleting.");
        return;
      }
      setSaving("Deleting member…");
      const res = await request(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteMember", id: member.id, memberNumber: member.memberNumber,
          version: latest.version, confirmed: true }),
      });
      const result = await res.json();
      if (!res.ok || !result.ok) {
        if (res.status === 409) await load();
        setDeleteError(result.error || "Could not delete member. Refresh and try again.");
        return;
      }
      pick("");
      tell("Member deleted");
      set({ ...latest, members: latest.members.filter(x => x.id !== member.id), version: latest.version + 1 });
      if (!directory) window.history.replaceState(null, "", "/dashboard/members");
      window.scrollTo({ top: 0 });
      await load().catch(() => tell("Member deleted. Refresh to update activity."));
    } catch {
      setDeleteError("Could not confirm deletion. Refresh Members before trying again.");
    } finally {
      inFlight.current = false;
      wait(false);
    }
  }
  async function submit(body: object) {
    if (inFlight.current) return;
    inFlight.current = true;
    wait(true);
    tell("");
    const kind = "op" in body ? (body.op as Partial<Command>).kind : undefined;
    setSaving(({ single: "Adding stamp…", purchase: "Saving package…", tier: "Changing membership…",
      attend: "Recording attendance…", redeem: "Redeeming reward…", award: "Updating points…",
      refer: "Linking referral…", reverse: "Reversing transaction…", adjust: "Updating points…",
      freeze: "Freezing package…", resume: "Resuming package…", extend: "Extending package…" } as Record<string,string>)[kind ?? ""] ||
      ("action" in body && body.action === "save" ? "Saving programme…" : "Saving changes…"));
    let committed = false;
    try {
      const res = await request(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-member": token },
        body: JSON.stringify({ ...body, version: data?.version }),
      });
      const result = await res.json();
      committed = res.ok;
      tell(res.ok ? "Saved successfully" : result.error || "Unable to save");
      if (res.ok || res.status === 409) {
        if (rewardScan(token)) {
          scan("");
          pick("");
          set(undefined);
          if (res.ok) tell("Reward confirmed · Points updated");
          window.scrollTo({ top: 0 });
          return;
        }
        let fresh: Data | undefined;
        const patch = result.patch as { version: number; at: number; states: { id: string; m: Member }[];
          audit?: Data["audit"][number] } | undefined;
        if (res.ok && data && patch && (scanner || transport || studio || initial !== "Members") && patch.version === data.version + 1 && "id" in body &&
            patch.states.some(state => state.id === body.id)) {
          const states = new Map(patch.states.map(state => [state.id, state.m]));
          fresh = { ...data, version: patch.version,
            members: data.members.map(member => ({ ...member, m: states.get(member.id) ?? member.m })),
            audit: patch.audit ? [...data.audit, patch.audit] : data.audit,
          };
          set(fresh);
          time(patch.at);
        } else {
          // Conflicts, settings saves, and old demo/server responses still perform a full refresh.
          setSaving(res.ok ? "Saved · Refreshing…" : "Refreshing member…");
          fresh = await load();
        }
        if (res.ok && fresh && "key" in body) {
          const current = fresh.members.find((x) => x.id === selected)?.m;
          const entry = current?.history.find((h) => h.key === body.key);
          if (entry && current) {
            const gift = available(current, Date.now()).find(g => g.key === entry.key + ":stamp");
            setUnlocked(gift?.key ?? "");
            const feedback = [
              entry.kind === "refer"
                ? "Referral linked"
                : entry.kind === "redeem"
                  ? "Gift recorded"
                  : entry.kind === "purchase" ? "Package saved · " + balance(current, Date.now()) + " points total"
                  : "Saved",
              ...current.gifts
                .filter((g) => g.used === entry.key)
                .map((g) => "Used " + g.name),
              ...current.gifts
                .filter((g) => g.key === entry.key + ":stamp")
                .map((g) => "Unlocked " + g.name),
              ...current.lots
                .filter((l) => l.key.startsWith(entry.key + ":"))
                .map((l) => pointSource(l.source) + " +" + l.total + " pts"),
              ...(entry.kind === "single"
                ? [
                    current.stamps +
                      (current.stamps === 1 ? " stamp" : " stamps"),
                  ]
                : []),
            ];
            tell(feedback.join(" · "));
          }
        }
      }
      window.scrollTo({ top: 0 });
    } catch {
      set(undefined);
      tell(committed ? "Saved, but refresh failed. Reload to see the update." : "Could not confirm the action. Refresh and check history before retrying.");
      window.scrollTo({ top: 0 });
    } finally {
      inFlight.current = false;
      wait(false);
    }
  }
  function scanned(value: string) {
    if (inFlight.current || addingMember) return;
    const code = parseLoyaltyScan(value);
    const input = rewardScan(value.trim()) ? value.trim() : code?.kind === "member" ? code.token : "";
    if (!input) {
      tell("Scan a membership or reward QR");
      return;
    }

    tell("");
    pick("");
    set(undefined);
    if (token === input) void load();
    else scan(input);
  }
  const d = data,
    r = d?.rules,
    u = d?.members.find((x) => x.id === selected);
  function rank(x: Person) {
    if (sort === "joined") return Date.parse(x.createdAt || "") || 0;
    if (sort === "points") return balance(x.m, t);
    if (sort === "visits") return x.m.visits.at(-1)?.at || 0;
    return x.m.visits.findLast((v) => !v.pack)?.at || 0;
  }
  const matches =
    (tab === "Members" || tab === "Customer Data") && !u
      ? (
          d?.members.filter(
            (x) =>
              (!filter || x.m.tier === filter) &&
              packageFilter(x.m, t, packageStatus) &&
              [x.name, x.memberNumber, x.phone, x.instagram]
                .join(" ")
                .toLowerCase()
                .includes(query.trim().toLowerCase()),
          ) ?? []
        ).sort((a, b) => rank(b) - rank(a))
      : [];
  const nav = directory ? ["Members", "Packages", "Attendance", "Rewards"] : scanner
    ? ["Reception"]
    : studio
      ? ["Settings"]
      : [
          "Overview",
          "Members",
          "Packages",
          "Attendance",
          "Revenue",
          "Rewards",
          ...(!transport ? ["Join QR"] : []),
          "Activity",
          "Settings",
        ];
  const today = d ? local(t, d.zone) : "";
  function navigate(page: string, id = "", todayOnly = false) {
    if (!transport && !studio && !scanner) {
      if (page === "Settings") {
        location.assign("/dashboard/settings");
        return;
      }
      if (initial === "Overview" || initial === "Customer Data") {
        location.assign(
          "/dashboard/members?section=" +
            page +
            "&member=" +
            encodeURIComponent(id) +
            (todayOnly ? "&today=1" : ""),
        );
        return;
      }
    }
    go(page);
    pick(id);
    tell("");
    if (page === "Members" && id && !transport && !studio && !scanner) void refreshMembers(id);
    if (page === "Attendance") range(todayOnly ? "Day" : "Month");
    window.scrollTo({ top: 0 });
  }
  return (
    <div className="hy" aria-busy={busy}>
      {deleteError && <NoticePopup title="Member not deleted" description={deleteError} onClose={() => setDeleteError("")} />}
      {busy && <div role="status" aria-live="polite" className="hy-operation"><LoaderCircle size={24} aria-hidden className="hy-spinner"/><span><b>{saving}</b><small>Keep this page open. Your changes are being confirmed.</small></span></div>}
      {!d && !note && !busy && <div role="status" className="hy-initial-load"><LoaderCircle size={22} aria-hidden className="hy-spinner"/> Loading dashboard…</div>}
      <div inert={busy}>
      {initial !== "Settings" && <div className="line">
        <div
          className={!studio && !scanner && !u ? "overview-title" : undefined}
        >
          <small>BeLoyal / {scanner ? "Reception" : "Hybrid loyalty"}</small>
          <h2>{u && !scanner ? "Member details" : tab}</h2>
        </div>
        {!studio && !transport && d?.enabled && (!u || d.manageMembers) && (d.admin || scanner || directory) &&
          (["Overview", "Members", "Reception"].includes(tab) || d.manageMembers) && <NewCustomerDialog hybridLocations={d.locations} onDialogChange={setAddingMember}
          onCreated={customer => {
            tell("Member created");
            setUnlocked("");
            if (scanner) {
              go("Reception");
              scan(customer.publicToken);
              pick("");
            } else if (directory) {
              go("Members");
              search(""); filterBy(""); setPackageStatus("");
              pick(customer.id);
              void refreshMembers(customer.id);
            }
            else { search(""); filterBy(""); setPackageStatus(""); void load().catch(() => tell("Member created. Refresh to see the new member.")); }
          }}/>}
      </div>}
      {!studio && !scanner && (transport || initial === "Members") && (
        <nav aria-label="Hybrid loyalty">
          {nav
            .filter(
              (n) =>
                transport || !["Overview", "Campaigns", "Settings"].includes(n),
            )
            .map((n) => (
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
            {nav
              .filter(
                (n) =>
                  transport ||
                  !["Overview", "Campaigns", "Settings"].includes(n),
              )
              .map((n) => (
                <option key={n}>{n}</option>
              ))}
          </select>
        </nav>
      )}
      {(scanner || directory) && !transport && d?.manageMembers && !token && !u && d.locations[0] &&
        <button type="button" className="active" onClick={() => navigate(tab === "Join QR" ? (scanner ? "Reception" : "Members") : "Join QR")}>
          {tab === "Join QR" ? (scanner ? "Back to scanner" : "Back to members") : "Join QR"}
        </button>}
      {scanner && !addingMember && tab !== "Join QR" && (
        <div className="box">
          {!phone && !token && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                scanned(String(new FormData(e.currentTarget).get("qr")));
                e.currentTarget.reset();
              }}
            >
              <input
                autoFocus
                name="qr"
                aria-label="Scan member"
                placeholder="Scan member or reward QR"
              />
            </form>
          )}
          {token && (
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
          )}
          {phone && !token && (
            <Scanner
              onError={() => tell("Allow camera access and reload to scan.")}
              constraints={{ facingMode: "environment" }}
              onScan={(codes) => scanned(codes[0].rawValue)}
            />
          )}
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
          {tab === "Join QR" && (d.admin ? <SignupPoster /> : d.manageMembers && d.locations[0] ? <BranchSignup location={d.locations[0]} /> : null)}
          {tab === "Overview" && d.admin && <Overview data={d} t={t} open={navigate} />}
          {tab === "Revenue" && d.admin && <Revenue history={d.members.flatMap(x => x.m.history).concat(d.archivedSales ?? [])} now={t} zone={d.zone} locations={d.locations} />}
          {tab === "Settings" && d.admin && (
            <Editor
              standardReferralStamps={d.standardReferralStamps}
              studioAccess={!!studio}
              demo={!!transport}
              key={d.version}
              rules={r}
              busy={busy}
              save={(rules) => submit({ action: "save", rules })}
              pilates={d.pilates}
              endpoint={endpoint}
            />
          )}
          {(tab === "Members" || tab === "Customer Data") && !u && (
            <div className="box">
              <div className="line">
                <h3>{matches.length} {matches.length === 1 ? "customer" : "customers"}</h3>
                {d.admin && <button type="button" disabled={!matches.length} onClick={() => {
                  const csv = customerCsv(matches, t, d.zone, { standard: r.standard.title, gold: r.gold.title });
                  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
                  const a = document.createElement("a");
                  a.href = url; a.download = "customer-data-" + local(t, d.zone) + ".csv";
                  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
                }}><Download size={16} aria-hidden /> Download CSV ({matches.length})</button>}
              </div>
              <div className="filters customer-data-filters">
                <input aria-label="Search customers"
                  placeholder="Name, phone, Instagram or member number"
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
                <select aria-label="Package status" value={packageStatus} onChange={e => setPackageStatus(e.target.value)}>
                  <option value="">All package statuses</option>
                  <option value="current">Has current package</option>
                  <option value="none">No current package</option>
                  {["Active", "Frozen", "Awaiting activation", "Queued", "Completed", "Expired"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <select
                aria-label="Sort members"
                value={sort}
                onChange={(e) => order(e.target.value)}
              >
                {[
                  ["joined", "Recently joined"],
                  ["stamp", "Recently stamped"],
                  ["visits", "Last visit"],
                  ["points", "Most points"],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <div className="gridx directory">
                {matches.map((x) => (
                  <button
                    className="member-row"
                    key={x.id}
                    onClick={() => navigate("Members", x.id)}
                  >
                    <span>
                      <b>{x.name}</b>
                      {(directory || (tab === "Customer Data" && d.admin)) ? <>
                        <span>{x.memberNumber}</span>
                        <span>Phone · {x.phone || "—"}</span>
                        <span>Instagram · {x.instagram || "—"}</span>
                        <span>{x.m.visits.length} visits{d.admin && <> · EGP {salesSummary(x.m.history, d.zone).total.toLocaleString("en-US")} paid</>}</span>
                      </> : <span>{x.phone || x.instagram || x.memberNumber}</span>}
                      <span>{r[x.m.tier].title}</span>
                    </span>
                    <span>
                      {x.m.tier === "gold"
                        ? balance(x.m, t) + " pts"
                        : x.m.stamps + " stamps"}
                      {sort === "joined" &&
                        x.createdAt &&
                        " · Joined " + date(Date.parse(x.createdAt), d.zone)}
                      {["stamp", "visits"].includes(sort) &&
                        rank(x) > 0 &&
                        " · " + date(rank(x), d.zone)}
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
              {!matches.length && (
                <p>
                  {d.members.length
                    ? "No matching members. Try changing the filters."
                    : "No members yet."}
                </p>
              )}
            </div>
          )}
          {tab === "Packages" && (
            <>
              {d.admin && <button onClick={() => navigate("Settings")}>
                Edit catalogue
              </button>}
              {d.members.map((x) =>
                x.m.packs.map((p, i) => (
                  <div key={p.key} className="box">
                    {x.name} · {status(p, t)} · {p.sessions - p.used}/
                    {p.sessions} left · {validity(p, d.zone)} ·{" "}
                    {i ? "Renewal" : "First purchase"}{d.admin && <> · EGP {p.paid}</>}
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
              <h3>Automatic bonuses</h3>
              <p>
                Package purchases earn {r.rate} points per EGP 100 before
                discounts. All eligible bonuses are added together.
              </p>
              {r.bonuses
                .filter((b) => b.enabled)
                .map((b, i) => (
                  <div className="box" key={i}>
                    <div className="line">
                      <b>{bonusTitles[b.kind]}</b>
                      <b>{bonusValue(b,d.standardReferralStamps)}</b>
                    </div>
                    {bonusDetails(b,d.standardReferralStamps)}
                  </div>
                ))}
              {d.admin && <button onClick={() => navigate("Settings")}>
                Edit rewards & bonuses
              </button>}
              <h3>Gifts issued & redeemed</h3>
              {[
                ...new Set(
                  d.members.flatMap((x) => x.m.gifts.map((g) => g.name)),
                ),
              ].map((n) => {
                const list = d.members.flatMap((x) =>
                  x.m.gifts.filter((g) => g.name === n),
                );
                return (
                  <details className="box" key={n}>
                    <summary>
                      {n} · {list.length} issued ·{" "}
                      {list.filter((g) => g.used).length} redeemed
                    </summary>
                    {d.members.map((x) =>
                      x.m.gifts
                        .filter((g) => g.name === n)
                        .map((g) => {
                          const event = x.m.history.find(
                            (h) => h.key === g.used,
                          );
                          return (
                            <div className="package-row" key={g.key}>
                              <b>
                                {x.name} ·{" "}
                                {g.stamp ? "Stamp " + g.stamp : g.cost + " pts"}
                              </b>
                              <p>
                                Unlocked {date(g.at, d.zone)} ·{" "}
                                {event
                                  ? "Redeemed " + date(event.at, d.zone)
                                  : available(x.m, t).includes(g)
                                    ? "Available"
                                    : "Expired or ineligible"}
                              </p>
                              {event && (
                                <p>
                                  {event.actor.split(" · ")[0]} ·{" "}
                                  {d.locations.find(
                                    (l) => l.id === event.branch,
                                  )?.name ?? event.branch}
                                </p>
                              )}
                            </div>
                          );
                        }),
                    )}
                  </details>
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
                {e.op.tier}{" "}
                {e.op.amount !== undefined && (
                  <b>
                    {e.op.amount > 0 ? "+" : ""}
                    {e.op.amount} pts{" "}
                  </b>
                )}
                {e.op.reason} ·{" "}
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
          {u && (
            <>
              {!scanner && (
                <button className="quiet" onClick={() => navigate("Members")}>
                  <ArrowLeft size={15} /> All members
                </button>
              )}
              {!transport && !studio && <button type="button" disabled={busy} onClick={() => void refreshMembers()}>Refresh member</button>}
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
                unlocked={unlocked}
                dismissGift={() => setUnlocked("")}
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
              {!scanner && !studio && !transport && d.enabled && d.standardReferralStamps &&
                (d.admin || (directory && d.manageMembers)) && (
                <div className="box">
                  <button type="button" disabled={busy} style={{color:"#a51d27", background:"#fff5f5", border:"1px solid #e5b5b8"}}
                    onClick={() => deleteDialog.current?.showModal()}>Delete member</button>
                  <dialog ref={deleteDialog} aria-labelledby="delete-member-title" className="m-auto w-[min(92vw,420px)] rounded-2xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-black/50">
                    <h3 id="delete-member-title">Delete {u.name}?</h3>
                    {u.phone && <p>{u.phone}</p>}
                    <p className="my-4">This permanently removes the profile, unused sessions and rewards, and disables the card. Past sales and referral history stay on record.</p>
                    <div className="line">
                      <button type="button" onClick={() => deleteDialog.current?.close()}>Cancel</button>
                      <button type="button" style={{background:"#a51d27",color:"white"}} onClick={() => {
                        deleteDialog.current?.close();
                        void deleteMember(u);
                      }}>Delete</button>
                    </div>
                  </dialog>
                </div>
              )}
            </>
          )}
        </>
      )}
      </div>
    </div>
  );
}
function centerForm(node: HTMLFormElement | null) {
  node?.scrollIntoView({ block: "center" });
}
function Checkout({
  unlocked, dismissGift,
  u,
  d,
  t,
  busy,
  post,
}: {
  unlocked: string;
  dismissGift: () => void;
  u: Person;
  d: Data;
  t: number;
  busy: boolean;
  post: (op: Partial<Command>, code?: string) => void;
}) {
  const canManage = d.admin || d.manageMembers;
  const { m } = u,
    r = d.rules,
    active = m.packs.find((p) => occupiesSlot(p, t)),
    queued = m.packs.find((p) => !p.start),
    pack = active ?? queued,
    chosen = d.rewardIndex === undefined ? undefined : r.shop[d.rewardIndex];
  const [gifts, select] = useState<string[]>([]),
    [shop, buy] = useState<number[]>(d.rewardIndex === undefined ? [] : [d.rewardIndex]),
    [price, amount] = useState(""),
    [discount, cut] = useState(""),
    [index, change] = useState(r.packages.findIndex((p) => p.enabled)),
    [reason, explain] = useState(""),
    [action, adjust] = useState<"Extend" | null>(null),
    [code, refer] = useState(""),
    [manual, setManual] = useState(""),
    [note, setNote] = useState(""),
    [direction, setDirection] = useState("add");
  const plan = r.packages[index],
    earnings = plan && packageEarnings(m, r, plan, t);
  const monthVisits = m.visits.filter(
    (v) => v.pack && v.date.startsWith(local(t, d.zone).slice(0, 7)),
  ).length;
  const valid = available(m, t);
  const points = balance(m, t);
  const pointsItems = r.shop.map((reward, index) => ({...reward,index}))
    .filter(s => s.enabled && (s.type !== "first" || !m.packs.length))
    .sort((a,b)=>a.cost-b.cost);
  const stampGifts = m.gifts.filter(g => g.stamp);
  const redeemed = stampGifts.filter(g => g.used);
  const closedGifts = stampGifts.filter(g => !valid.includes(g)).reverse();
  const progress = stampRewardProgress(m, r, t);
  const giftSummary = [valid.length ? valid.length + " available" : "",
    redeemed.length ? redeemed.length + " redeemed" : ""].filter(Boolean).join(" · ") ||
    (progress.upcoming[0] ? "Next at stamp " + progress.upcoming[0].stamp : "View stamp rewards");
  const justEarned = valid.find(g => g.key === unlocked);
  const firstOffer = valid.find(g => g.type === "first");
  const selectedRewards = [
    ...valid.filter((g) => gifts.includes(g.key)),
    ...shop.map((i) => r.shop[i]),
  ];
  const spending = shop.reduce((n, i) => n + r.shop[i].cost, 0);
  const matches = (kind: string) =>
    selectedRewards.every((g) => usage(g.type) === kind) &&
    spending <= balance(m, t);
  const due = (base: number) =>
    base -
    Number(discount) -
    selectedRewards.reduce(
      (n, g) =>
        n +
        (g.type === "package"
          ? g.value
          : ["first", "single"].includes(g.type)
            ? Math.round((base * g.value) / 100)
            : 0),
      0,
    );
  const referral = referralTarget(code, true);
  const gold = m.tier === "gold";
  const [view, setTask] = useState<string>(chosen ? (usage(chosen.type) === "redeem" ? "store" : usage(chosen.type)) : "");
  const panel = useRef<HTMLDivElement>(null);
  const previousView = useRef("");
  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    const title = panel.current?.querySelector<HTMLElement>("[data-panel-title]");
    title?.focus({ preventScroll: true });
    title?.scrollIntoView({ block: "start" });
  }, [view]);
  function openAction(next: string, gift?: string) {
    select(gift ? [gift] : []);
    buy([]);
    cut("");
    amount("");
    adjust(null);
    setManual("");
    setNote("");
    setDirection("add");
    change(r.packages.findIndex(p => p.enabled));
    setTask(next);
  }
  const task = view === "store" ? "redeem" : view;
  const allowance = canManage ? 1000000 : receptionRemaining(m, r, t, d.zone);
  function send(op: Partial<Command>, title: string) {
    const repeat =
      ["attend", "single"].includes(op.kind!) &&
      m.visits.some((v) => v.date === local(t, d.zone));
    setPending({ op: { ...op, repeat }, title });
  }
  const [pending, setPending] = useState<{
    op: Partial<Command>;
    title: string;
  } | null>(null);
  function checkout(kind: "purchase" | "single" | "redeem") {
    const base =
      kind === "purchase"
        ? r.packages[index].price
        : kind === "single"
          ? Number(price)
          : 0;
    const list = selectedRewards;
    const total = kind === "redeem" ? 0 : due(base);
    send(
      {
        kind,
        price: kind === "single" ? base : undefined,
        index: kind === "purchase" ? index : undefined,
        discount: kind === "redeem" ? 0 : Number(discount),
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
        (kind !== "redeem" ? " · Pay EGP " + total : "") +
        (kind === "purchase" ? " · Earn " + earnings.total + " pts" : "") +
        (spending ? " · Spend " + spending + " pts" : "") +
        (list.length ? " · " + list.map((g) => g.name).join(", ") : ""),
    );
  }
  return (
    <div className="box member-checkout" ref={panel}
      onClick={(event) => {
        const summary = (event.target as Element).closest("summary");
        if (!summary) return;
        requestAnimationFrame(() => {
          const group = summary.closest("details");
          if (group?.open && (group.getBoundingClientRect().bottom > window.innerHeight - 20 || summary.getBoundingClientRect().top > window.innerHeight * 0.55))
            summary.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
        });
      }}>
      {justEarned && !chosen && !pending && <GiftPopup gift={justEarned} memberName={u.name}
        zone={d.zone} close={dismissGift} apply={()=>{
          dismissGift();
          const next = usage(justEarned.type);
          if (next === "redeem") send({kind:"redeem", gifts:[justEarned.key]}, "Give "+justEarned.name+" and mark as used");
          else openAction(next, justEarned.key);
        }}/>}
      {pending && (
        <dialog
          className="confirm-club"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => setPending(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const code = new FormData(e.currentTarget).get("claim");
              post(pending.op, code ? String(code) : undefined);
              setPending(null);
            }}
          >
            <small>Confirm for {u.name}</small>
            <h3>{pending.title}</h3>
            {pending.op.kind === "purchase" && firstOffer && !pending.op.gifts?.includes(firstOffer.key) && (
              <p role="alert"><b>{firstOffer.name} hasn’t been applied.</b> Confirming this purchase ends the offer.
                {chosen ? " Clear this scan and scan the membership QR to use it instead." : " Cancel and select it under Stamp rewards to apply it."}</p>
            )}
            {pending.op.repeat && (
              <p>Another visit today. Count this as a separate session?</p>
            )}
            {!chosen && requiresRewardCode(!!d.standardReferralStamps, pending.op) && (
              <label>
                Ask the member to open their web card and tap “{d.standardReferralStamps ? "Show stamp gift code" : "Show redemption code"}”. Enter the 4 digits to confirm this gift.
                <input
                  name="claim"
                  required
                  inputMode="numeric"
                  maxLength={4}
                  pattern="[0-9]{4}"
                  placeholder="4-digit code"
                />
              </label>
            )}
            <div className="line">
              <button type="button" onClick={() => setPending(null)}>
                Cancel
              </button>
              <button disabled={busy} className="active">
                Confirm
              </button>
            </div>
          </form>
        </dialog>
      )}
      {!task && <>
      <div className="member-identity" data-panel-title tabIndex={-1}>
      <small>
        {r[m.tier].title} · {u.memberNumber}
      </small>
      <h3>{u.name}</h3>
      <p>
        {[
          u.phone,
          u.instagram,
          u.createdAt && "Joined " + date(Date.parse(u.createdAt), d.zone),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <p>
        {gold
          ? balance(m, t) +
            " points · " +
            monthVisits +
            " package visits this month"
          : m.stamps + " / " + (m.stamps ? m.target : r.target) + " stamps · " + points + " points"}
      </p>
      </div>
      {gold &&
        [active, queued].map(
          (p) =>
            p && (
              <div key={p.key} className="package-row line">
                <div>
                  <b>
                    {status(p, t)} · {p.sessions - p.used} of {p.sessions} left
                  </b>
                  <div>{validity(p, d.zone)}</div>
                </div>
                {p === active &&
                  (r.packageExceptions || p.frozenAt !== undefined) && (
                    <div>
                      <button
                        disabled={busy}
                        onClick={() =>
                          send(
                            {
                              kind:
                                p.frozenAt !== undefined ? "resume" : "freeze",
                              target: p.key,
                            },
                            p.frozenAt !== undefined
                              ? "Resume package"
                              : "Freeze package",
                          )
                        }
                      >
                        {p.frozenAt !== undefined ? "Resume" : "Freeze"}
                      </button>
                      {canManage && r.packageExceptions && (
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
      {canManage && active && action && (
        <form
          className="package-row"
          ref={centerForm}
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            const reason = String(fields.get("reason")).trim();
            if (!reason) return;
            send(
              {
                kind: "extend",
                target: active.key,
                reason,
                days: Number(fields.get("days")),
              },
              "Extend package by " + fields.get("days") + " days?",
            );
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
      {gold && pack && (
        <>
          {" "}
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
        </>
      )}
      <div className="quick-actions">
        {[
          {
            key: "single",
            label: "Add stamp",
            hint: "Paid single session",
            icon: Stamp,
          },
          {
            key: "purchase",
            label: m.packs.length ? "Renew package" : "Sell package",
            hint: queued ? (active ? "Next package queued" : "Start package first") : "Points automatic",
            icon: Layers,
          },
          {
            key: "award",
            label: "Give bonus",
            hint: canManage
              ? "Give or correct points"
              : allowance + " left today",
            icon: BadgePlus,
          },
          {
            key: "redeem",
            label: "Give gift",
            hint: giftSummary,
            icon: Gift,
          },
        ]
          .concat(pointsItems.length ? [{key:"store",label:"Points rewards",hint:points+" pts · "+pointsItems.filter(s=>s.cost<=points).length+" in budget",icon:Wallet}] : [])
          .filter(
            (a) =>
              a.key === "redeem" || a.key === "store" ||
              (gold
                ? a.key === "purchase" ||
                  (a.key === "award" && (canManage || r.receptionDailyLimit > 0))
                : a.key === "single"),
          )
          .map(({ key, label, hint, icon: Icon }) => (
            <button
              key={key}
              aria-label={label}
              disabled={busy || (key === "purchase" && !!queued)}
              onClick={() => openAction(key)}
            >
              <ChevronRight className="action-arrow" size={17} />
              <Icon size={20} />
              <b>{label}</b>
              <span>{hint}</span>
            </button>
          ))}
      </div>
      </>}
      {!!task && (
        <section key={view} className="checkout-action">
          <div className="action-heading" data-panel-title tabIndex={-1}>
            {chosen ? <strong>Member selected · {chosen.name} · {chosen.cost} pts</strong> :
            <button disabled={busy} onClick={() => openAction("")}>
              <ArrowLeft size={16}/> All actions
            </button>}
            <small>{u.name} · {u.memberNumber} · {balance(m,t)} pts</small>
            <h3>{task === "single" ? "Add stamp" : task === "purchase"
              ? (m.packs.length ? "Renew package" : "Sell package")
              : task === "award" ? "Give bonus" : view === "store" ? "Points rewards"
              : "Give gift"}</h3>
          </div>
          {task === "award" ? (
            <>
              <b>
                {canManage
                  ? "Give or correct points"
                  : "Give extra points · " + allowance + " left today"}
              </b>
              <p>
                {canManage
                  ? "Use this for a special award or correction."
                  : "Add only an extra bonus approved by the studio. Enter a reason for the owner."}{" "}
                Package and attendance bonuses are automatic.
              </p>
              {canManage && (
                <label>
                  Action
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value)}
                  >
                    <option value="add">Give points</option>
                    <option value="remove">Remove points</option>
                  </select>
                </label>
              )}
              <div className="line">
                {[25, 50, 100]
                  .filter((n) => n <= allowance)
                  .map((n) => (
                    <button key={n} onClick={() => setManual(String(n))}>
                      {direction === "add" ? "+" : "−"}
                      {n} pts
                    </button>
                  ))}
              </div>
              <label>
                Points
                <input
                  value={manual}
                  type="number"
                  min={1}
                  max={allowance}
                  onChange={(e) => setManual(e.target.value)}
                />
              </label>
              <label>
                Reason
                <input
                  value={note}
                  maxLength={100}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <button
                className="active"
                disabled={
                  busy ||
                  !note.trim() ||
                  !Number.isInteger(+manual) ||
                  +manual < 1 ||
                  +manual > allowance ||
                  (direction === "remove" && +manual > balance(m, t))
                }
                onClick={() =>
                  send(
                    {
                      kind: canManage ? "adjust" : "award",
                      amount: (direction === "add" ? 1 : -1) * Number(manual),
                      reason: note.trim(),
                    },
                    (direction === "add" ? "Give " : "Remove ") +
                      manual +
                      " points · " +
                      note,
                  )
                }
              >
                {direction === "add" ? "Give points" : "Remove points"}
              </button>
            </>
          ) : (
            <>
              {task === "single" && (
                <p>
                  One paid single earns one stamp and switches the card to
                  Standard.
                </p>
              )}

              {task === "purchase" && selectedRewards.length > 0 && plan && matches("purchase") &&
                <p role="status" className="package-row"><b>{selectedRewards.map(g => g.name).join(" · ")} selected</b><br/>
                  Pay EGP {due(plan.price)} instead of EGP {plan.price}. Confirm the package purchase to use this reward.</p>}
              {task === "purchase" && (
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
                              {p.sessions} sessions · {p.days} days · EGP{" "}
                              {p.price}
                            </option>
                          ),
                      )}
                    </select>
                  </label>
              )}
              {task === "single" && (
                  <label>
                    Single price · EGP
                    <input
                      type="number"
                      min="1"
                      value={price}
                      onChange={(e) => amount(e.target.value)}
                    />
                  </label>
              )}
              {!chosen && view !== "store" && ((task === "redeem") ||
                valid.some(
                  (g) => task === "redeem" || task === usage(g.type),
                )) && (
                <details open>
                  <summary>
                    Available stamp rewards ·{" "}
                    {
                      valid.filter(
                        (g) => task === "redeem" || task === usage(g.type),
                      ).length
                    }
                  </summary>
                  {task === "redeem" && <p>{valid.length
                    ? "Choose a reward and confirm with the member’s four-digit code."
                    : "No unlocked rewards available right now. See the next eligible reward below."}</p>}
                  {valid
                    .filter((g) => task === "redeem" || task === usage(g.type))
                    .map((g) => (
                      <div className="package-row" key={g.key}>
                        <b>{g.name}</b>
                        <p>
                          Stamp {g.stamp} · Use by {date(g.end, d.zone)}
                        </p>
                        {usage(g.type) === "redeem" ? (
                          <button
                            className="active"
                            disabled={busy}
                            onClick={() =>
                              send(
                                { kind: "redeem", gifts: [g.key] },
                                "Give " + g.name + " and mark as used",
                              )
                            }
                          >
                            Mark as given
                          </button>
                        ) : task === "redeem" ? (
                          <button
                            onClick={() => {
                              openAction(usage(g.type), g.key);
                            }}
                          >
                            Apply to{" "}
                            {usage(g.type) === "single"
                              ? "single session"
                              : "package"}
                          </button>
                        ) : (
                          <label>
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
                            Apply to{" "}
                            {usage(g.type) === "single"
                              ? "single session"
                              : "package purchase"}{" "}

                          </label>
                        )}
                      </div>
                    ))}
                  {task === "redeem" && (
                    <div className="stamp-reward-upcoming">
                      <div className="line">
                        <h3>Upcoming rewards</h3>
                        <b>{progress.stamps} / {progress.target} stamps</b>
                      </div>
                      {progress.upcoming.length ? progress.upcoming.map((g, i) => (
                        <div className={"stamp-reward-next" + (i === 0 ? " is-next" : "")} key={g.stamp}>
                          <div><b>{g.name}</b><p>Stamp {g.stamp} · {g.stamp - progress.stamps} more {g.stamp - progress.stamps === 1 ? "stamp" : "stamps"}</p></div>
                          {i === 0 && <span>Next reward</span>}
                        </div>
                      )) : <p>{progress.complete ? "Cycle completed. The next paid single starts a new stamp cycle." : "No further eligible milestones in this cycle."}</p>}
                      {progress.blocked.map(g => (
                        <div className="stamp-reward-ineligible" key={g.stamp}>
                          <b>Stamp {g.stamp} · {g.name}</b>
                          <p>Not eligible — first package already purchased.</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {task === "redeem" && closedGifts.length > 0 && (
                    <div className="gift-history">
                      <h3>Reward history</h3>
                      {closedGifts.map(g => {
                        const used = m.history.find(h => h.key === g.used);
                        return <div key={g.key}>
                          <b>Stamp {g.stamp} · {g.name}</b>
                          <p>{g.used ? "Redeemed" + (used ? " · " + new Date(used.at).toLocaleString("en-GB", {timeZone:d.zone, dateStyle:"medium",timeStyle:"short"}) : "")
                            : g.end <= t ? "Expired · " + date(g.end,d.zone) : "First package already purchased"}</p>
                        </div>
                      })}
                    </div>
                  )}
                </details>
              )}
              {
                <>
                  {!chosen && view === "store" && (
                    <div className="points-menu">
                      {pointsItems.map(s => {
                        const use = usage(s.type);
                        const direct = use === "redeem";
                        const checked = shop.includes(s.index);
                        const needs = s.cost - points + (checked ? 0 : spending);
                        const blocked = use === "purchase" && !!queued;
                        return <button type="button" key={s.index}
                          aria-pressed={direct ? checked : undefined}
                          disabled={busy || blocked || (!checked && (needs > 0 || (!direct && !!shop.length)))}
                          onClick={()=>{
                            if (direct) buy(checked ? shop.filter(i=>i!==s.index) : [...shop,s.index]);
                            else {openAction(use); buy([s.index]);}
                          }}>
                          <span>{s.name}<span>{blocked ? "Package awaiting activation" : checked ? "Selected · Tap to remove" : needs > 0 ? needs+" more points needed" :
                            !direct && shop.length ? "Deselect the other reward first" :
                            use === "purchase" ? "Apply to package →" : use === "single" ? "Apply to paid single →" :
                            s.type === "friend" ? "Apply "+s.value+"% at the desk" : "Select reward"}</span></span>
                          <b>{s.cost} pts</b>
                        </button>;
                      })}
                    </div>
                  )}
                  {!chosen && (task === "purchase" || task === "single") &&
                    r.shop.some((s) => s.enabled && usage(s.type) === task) && (
                      <details open={shop.length > 0}>
                        <summary>Spend points · {shop.length} selected</summary>
                        {r.shop.map(
                          (s, i) =>
                            s.enabled &&
                            usage(s.type) === task && (
                              <label key={i}>
                                <input
                                  type="checkbox"
                                  disabled={
                                    !shop.includes(i) &&
                                    s.cost + spending > balance(m, t)
                                  }
                                  checked={shop.includes(i)}
                                  onChange={(e) =>
                                    buy(
                                      e.target.checked
                                        ? [...shop, i]
                                        : shop.filter((k) => k !== i),
                                    )
                                  }
                                />
                                {s.name} · {s.cost} pts ·{" "}
                                {s.type === "friend"
                                  ? "Apply " + s.value + "% at the desk"
                                  : usage(s.type) === "purchase"
                                    ? "With a package"
                                    : usage(s.type) === "single"
                                      ? "With a single"
                                      : "Redeem now"}
                              </label>
                            ),
                        )}
                      </details>
                    )}
                  {selectedRewards.length > 0 && (
                    <p className="package-row">
                      {matches("purchase")
                        ? "Confirm with package purchase"
                        : matches("single")
                          ? "Confirm with paid single"
                          : matches("redeem")
                            ? "Confirm with Redeem points"
                            : "Select rewards for one checkout at a time"}{" "}
                      {spending > 0 && <> · {spending} points selected · {points - spending} remaining before earnings</>}
                    </p>
                  )}
                  {shop.length > 0 && matches("redeem") && (
                    <button disabled={busy} onClick={() => checkout("redeem")}>
                      Redeem points
                    </button>
                  )}
                </>
              }
              {task !== "redeem" && (
                <details>
                  <summary>Additional discount</summary>{" "}
                  <label>
                    Additional discount · EGP
                    <input
                      type="number"
                      min="0"
                      value={discount}
                      onChange={(e) => cut(e.target.value)}
                    />
                  </label>
                </details>
              )}
              {task === "single" && (
                <div>

                  {price && matches("single") && (
                    <p>Pay EGP {due(+price)} · 1 stamp</p>
                  )}
                  <button
                    className="active"
                    disabled={
                      busy ||
                      !price ||
                      !matches("single") ||
                      due(+price) <= 0 ||
                      +discount < 0
                    }
                    onClick={() => checkout("single")}
                  >
                    Confirm paid single · Add 1 stamp
                  </button>
                </div>
              )}
              {task === "purchase" && (
                <div>

                  {queued ? (
                    <p>
                      Next package already purchased. Record its first session
                      when eligible.
                    </p>
                  ) : (
                    plan &&
                    matches("purchase") && (
                      <div className="package-row">
                        <div className="line">
                          <b>Pay EGP {due(plan.price)}</b>
                          <span>List EGP {plan.price}</span>
                        </div>
                        <p>Base points on full price · +{earnings.base}</p>
                        {earnings.bonuses.map((b) => (
                          <p key={b.kind}>
                            {bonusTitles[b.kind]} · +{b.amount}
                          </p>
                        ))}
                        <b>Earn {earnings.total} points</b>
                        <p>
                          {active
                            ? "Queued behind current package."
                            : m.packs.length
                              ? "No early renewal bonus. No active sessions left."
                              : "First purchase."}
                        </p>
                      </div>
                    )
                  )}
                  <button
                    className="active"
                    disabled={
                      busy ||
                      !!queued ||
                      index < 0 ||
                      !matches("purchase") ||
                      due(plan.price) < 0 ||
                      +discount < 0
                    }
                    onClick={() => checkout("purchase")}
                  >
                    {m.packs.length ? "Renew" : "Purchase"} package
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
      {!task && <div className="member-more">
      <small>More options</small>
      <details>
        <summary>
          {!m.ref && !m.visits.length && !m.packs.length
            ? "Add referrer before checkout"
            : "Referrals"}{" "}
          · {u.memberNumber.replace(/^BL-/, "")}
        </summary>
        <p>
          Share this member’s code with a new friend. To link someone who
          invited {u.name}, enter their code or phone before the first visit or
          purchase.
        </p>
        {r.bonuses
          .filter((b) => b.enabled && b.kind.startsWith("friend"))
          .map((b) => (
            <p key={b.kind}>
              {d.standardReferralStamps && !gold ? standardReferral(b) : "+" + b.amount + " pts · " + condition(b)}
            </p>
          ))}
        <p>
          {m.referralStamps?.map(credit => (
            <span key={credit.key} style={{ display:"block" }}>{date(credit.at,d.zone)} · {credit.source==="friendVisit" ? "First single" : "First package"} · +{credit.count} {credit.count===1?"stamp":"stamps"}</span>
          ))}
          Referred by{" "}
          {d.members.find((x) => x.id === m.ref)?.name ||
            (m.ref ? "Member" : "—")}
        </p>
        {d.members
          .filter((x) => x.m.ref === u.id)
          .map((x) => (
            <p key={x.id}>{x.name}</p>
          ))}
        {!m.ref && !m.visits.length && !m.packs.length && (
          <>
            <ReferralField staff value={code} onChange={refer} disabled={busy}/>
            <button
              disabled={busy || !referral}
              onClick={() =>
                send(
                  { kind: "refer", target: referral },
                  "Link referral to " + referral,
                )
              }
            >
              Link referral
            </button>
          </>
        )}
      </details>
      <details>
        <summary>Other transactions</summary>
        <button
          disabled={busy || (!gold && !!queued)}
          onClick={() => openAction(gold ? "single" : "purchase")}
        >
          {gold
            ? "Paid single · switch to Standard"
            : queued ? "Package already waiting to start" : "Buy package · switch to Gold"}
        </button>
      </details>
      <details>
      <summary>Change membership</summary>
      <p>Switch tiers without recording a sale or visit.</p>
      <button
        disabled={busy}
        onClick={() =>
          send(
            { kind: "tier", tier: m.tier === "gold" ? "standard" : "gold" },
            "Switch membership",
          )
        }
      >
        Switch to {gold ? r.standard.title : r.gold.title}
      </button>
      </details>
      {gold && (
        <details>
          <summary>Points & bonuses</summary>
          <p>
            <b>{balance(m, t)} points</b> · {r.months} months from each award
          </p>
          {r.bonuses
            .filter((b) => b.enabled && b.kind === "monthly")
            .map((b) => (
              <div className="line" key={b.threshold}>
                <span>
                  {monthVisits} / {b.threshold} package visits this month
                </span>
                <b>
                  {monthVisits >= b.threshold ? "Reached" : "Next"} · +
                  {b.amount} pts
                </b>
              </div>
            ))}
          <details>
            <summary>Points earned & expiry</summary>
            {!m.lots.length && <p>No points earned yet.</p>}
            {[...m.lots].reverse().map((l) => (
              <div key={l.key} className="package-row">
                <b>
                  {pointSource(l.source)} · +{l.total}
                </b>
                <p>
                  {date(l.at, d.zone)} ·{" "}
                  {l.end <= t
                    ? "Expired"
                    : l.left + " left until " + date(l.end, d.zone)}
                </p>
              </div>
            ))}
          </details>
        </details>
      )}
      {gold && canManage && m.history.some((h) => isException(h.kind)) && (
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
            {status(p, t)} · {p.used}/{p.sessions} used{d.admin && <> · EGP {p.paid} of {p.price}</>} · {p.points}+{p.bonus} pts
          </p>
        ))}
        {m.lots.map((l) => (
          <p key={l.key}>
            {pointSource(l.source)} · {l.left}/{l.total} pts ·{" "}
            {date(l.end, d.zone)}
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
        {canManage && (
          <>
            <input
              placeholder="Correction reason"
              value={reason}
              onChange={(e) => explain(e.target.value)}
            />
          </>
        )}
        {[...m.history].reverse().map((h) => (
          <p key={h.key}>
            {date(h.at, d.zone)} · {h.kind} · {h.actor.split(" · ")[0]} ·{" "}
            {h.before} → {h.after}{d.admin && <> · EGP {h.paid} · {h.reason}</>}
            {canManage &&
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
      </div>}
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
