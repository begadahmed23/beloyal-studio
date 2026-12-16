"use client";
import { useEffect, useRef, useState } from "react";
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
}: {
  token: string;
  shop: Shop;
  points: number;
  hasPackage: boolean;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [claim, show] = useState<{
    qr: string;
    index: number;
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
      show({ index, qr: data.qr });
      modal.current?.scrollTo(0, 0);
    } catch {
      report("Couldn’t load your QR. Please try again.");
    } finally {
      wait(undefined);
    }
  }
  if (!shop.some((s) => s.enabled)) return null;
  return (
    <>
      <button
        type="button"
        className="choose-reward"
        onClick={() => modal.current?.showModal()}
      >
        Choose a reward →
      </button>
      <dialog className="member-rewards" ref={modal} aria-label="Spend points">
        <header>
          <b>{points} points</b>
          <button type="button" onClick={() => modal.current?.close()}>
            Close
          </button>
        </header>
        {claim ? (
          <>
            <h2>{shop[claim.index].name}</h2>
            <p>
              {shop[claim.index].cost} pts · {condition(shop[claim.index].type)}
            </p>
            {left > 0 ? (
              <>
                <QRCode value={claim.qr} size={224} level="M" />
                <p>
                  Show reception · {Math.floor(left / 60)}:
                  {String(left % 60).padStart(2, "0")} left
                </p>
              </>
            ) : (
              <button
                disabled={loading !== undefined}
                onClick={() => choose(claim.index)}
              >
                Get a fresh QR
              </button>
            )}
            <p>
              Points are spent when reception confirms. Closing this screen
              won’t cancel a shared QR.
            </p>
            <button
              onClick={() => {
                show(undefined);
                report("");
              }}
              disabled={loading !== undefined}
            >
              Back to rewards
            </button>
          </>
        ) : (
          <>
            <h2>Pick your reward</h2>
            <p>Choose one to show at reception.</p>
            {shop.map((s, i) => {
              if (!s.enabled || (s.type === "first" && hasPackage)) return null;
              return (
                <button
                  className="reward-option"
                  key={i}
                  disabled={points < s.cost || loading !== undefined}
                  onClick={() => choose(i)}
                >
                  {s.name}
                  <small>
                    {s.cost} pts · {condition(s.type)}
                  </small>
                  <strong>
                    {points < s.cost
                      ? s.cost - points + " more points"
                      : loading === i
                        ? "Preparing…"
                        : "Show QR →"}
                  </strong>
                </button>
              );
            })}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
