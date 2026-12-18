"use client";
import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Gift,
  TicketPercent,
  Users,
  Sparkles,
  LockKeyhole,
  X,
  QrCode,
  ArrowLeft,
} from "lucide-react";
import QRCode from "react-qr-code";
import type { Rules } from "@/lib/hybrid/rules";
import { rewardTask } from "@/lib/hybrid/reward-scan";

type Shop = Rules["shop"];
function condition(type: string) {
  if (type === "first") return "First package only";
  if (rewardTask(type) === "purchase") return "With a package";
  if (type === "single") return "With a paid single session";
  return "At reception";
}
export function MemberRewards({
  token,
  shop,
  points,
  hasPackage,
  staffRedemption = false,
}: {
  token: string;
  shop: Shop;
  points: number;
  hasPackage: boolean;
  staffRedemption?: boolean;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [claim, show] = useState<{
    qr: string;
    index: number;
    reward: string;
    points: number;
  }>();
  const [loading, wait] = useState<number>();
  const [error, report] = useState("");
  const [left, tick] = useState(0);
  useEffect(() => {
    if (!claim) return;
    const until = Date.now() + 300000;
    const timer = setInterval(
      () => tick(Math.max(0, Math.ceil((until - Date.now()) / 1000))),
      1000,
    );
    return () => clearInterval(timer);
  }, [claim]);
  async function choose(index: number) {
    wait(index);
    report("");
    try {
      const res = await fetch(
        "/api/customers/card/" + encodeURIComponent(token) + "?reward=" + index,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (
        !res.ok ||
        !data.qr ||
        data.points !== points ||
        JSON.stringify(data.reward) !== JSON.stringify(shop[index])
      ) {
        report(data.message || "Rewards changed. Refresh your card.");
        return;
      }
      tick(300);
      show({ index, qr: data.qr, reward: JSON.stringify(data.reward), points });
      modal.current?.scrollTo(0, 0);
    } catch {
      report("Couldn’t load your QR. Please try again.");
    } finally {
      wait(undefined);
    }
  }
  const offers = shop
    .map((reward, index) => ({ ...reward, index }))
    .filter((s) => s.enabled && !(s.type === "first" && hasPackage))
    .sort((a, b) => a.cost - b.cost);
  if (!offers.length) return null;
  const ready = offers.filter((s) => s.cost <= points);
  const later = offers.slice(ready.length);
  const selected = claim && claim.points === points && claim.reward === JSON.stringify(shop[claim.index])
    && offers.some(s => s.index === claim.index) ? shop[claim.index] : undefined;
  function option(s: (typeof offers)[number]) {
    const locked = points < s.cost;
    const Icon =
      s.type === "friend"
        ? Users
        : rewardTask(s.type) !== "redeem"
          ? TicketPercent
          : s.type === "session"
            ? Sparkles
            : Gift;
    if (staffRedemption) return (
      <div key={s.index} className="reward-option">
        <span className="perk-symbol"><Icon size={19} strokeWidth={1.6} /></span>
        <span>{s.name}<span className="perk-hint">
          {locked ? (s.cost - points).toLocaleString("en-US") + " more points" : condition(s.type)}
        </span></span>
        <span className="perk-price">{s.cost.toLocaleString("en-US")} pts</span>
        {locked && <LockKeyhole size={14} />}
      </div>
    );
    return (
      <button
        type="button"
        key={s.index}
        className="reward-option"
        disabled={locked || loading !== undefined}
        onClick={() => choose(s.index)}
      >
        <span className="perk-symbol">
          <Icon size={19} strokeWidth={1.6} />
        </span>
        <span>
          {s.name}
          <span className="perk-hint">
            {locked
              ? (s.cost - points).toLocaleString("en-US") + " more points"
              : loading === s.index
                ? "Preparing QR…"
                : condition(s.type)}
          </span>
        </span>
        <span className="perk-price">{s.cost.toLocaleString("en-US")} pts</span>
        {locked ? <LockKeyhole size={14} /> : <ChevronRight size={17} />}
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        className="choose-reward"
        onClick={() => modal.current?.showModal()}
      >
        <Gift size={19} /> {staffRedemption ? "View rewards · " + ready.length + " available" : "Choose a reward"} <ChevronRight size={18} />
      </button>
      <dialog className="member-rewards" ref={modal} aria-label="Your rewards">
        <header>
          <div>
            <h2>{selected ? "Your reward" : "Your rewards"}</h2>
            <div className="perk-balance">
              ✦　{points.toLocaleString("en-US")} points available
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => modal.current?.close()}
          >
            <X size={18} />
          </button>
        </header>
        {error && <p role="alert">{error}</p>}
        {claim && !selected && <p role="alert">Your points or rewards changed. Choose a reward again for a fresh QR.</p>}
        {claim && selected ? (
          <div className="perk-claim">
            <h3>{selected.name}</h3>
            <p>
              {selected.cost} pts · {condition(selected.type)}
            </p>
            {left > 0 ? (
              <>
                <QRCode value={claim.qr} size={224} level="M" />
                <b>Show this QR at reception</b>
                <p>
                  Expires in {Math.floor(left / 60)}:
                  {String(left % 60).padStart(2, "0")}
                </p>
              </>
            ) : (
              <button
                type="button"
                disabled={loading !== undefined}
                onClick={() => choose(claim.index)}
              >
                Get a fresh QR
              </button>
            )}
            <div className="perk-note">
              Points are spent when reception confirms. Closing this screen
              won’t cancel a shared QR.
            </div>
            <button
              type="button"
              className="perk-back"
              onClick={() => {
                show(undefined);
                report("");
              }}
              disabled={loading !== undefined}
            >
              <ArrowLeft size={16} /> Back to rewards
            </button>
          </div>
        ) : (
          <div className="perk-list">
            {ready.length > 0 && (
              <>
                <h3>
                  Ready to redeem <span>{ready.length}</span>
                </h3>
                <p>
                  {staffRedemption ? "Show this list to reception and tell them which reward you want." :
                    <><QrCode size={16} /> Tap a reward to show its QR at reception.</>}
                </p>
                {ready.map(option)}
              </>
            )}
            {later.length > 0 && (
              <>
                <h3>Next to unlock</h3>
                {later.map(option)}
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
