"use client";

import { Gift } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { date } from "@/lib/hybrid/display";
import type { Member } from "@/lib/hybrid/engine";
import { rewardTask } from "@/lib/hybrid/reward-scan";

type Reward = Member["gifts"][number];

function guidance(gift: Reward) {
  if (gift.type === "first")
    return "Ask reception to apply this before you pay for your first package. Once you buy that package, this offer ends.";
  if (gift.type === "package")
    return "Ask reception to apply this when you buy a package.";
  if (gift.type === "single")
    return "Ask reception to apply this before you pay for your next single session.";
  return "Ask reception for your gift and show your code when you collect it.";
}

export function GiftPopup({
  gift,
  zone,
  code,
  apply,
  close,
  memberName,
}: {
  gift: Reward;
  zone?: string;
  code?: string;
  apply?: () => void;
  close: () => void;
  memberName?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [revealed, reveal] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const task = rewardTask(gift.type);
  return (
    <dialog
      ref={dialog}
      className="stamp-celebration"
      aria-label="Stamp reward unlocked"
      onCancel={close}
    >
      <div className="stamp-banner">
        <span aria-hidden="true">
          ✦ <Gift size={32} strokeWidth={1.5} /> ✦
        </span>
        Stamp {gift.stamp} · Reward unlocked
      </div>
      <div className="stamp-body">
        {memberName && <b>{memberName}</b>}
        <h3>{gift.name}</h3>
        <p>
          {apply
            ? gift.type === "first"
              ? "Apply before confirming the first package. Buying it without this discount ends the offer."
              : "Confirm with the member’s code at checkout."
            : guidance(gift)}
        </p>
        <p>Use by {date(gift.end, zone)}</p>
        {apply ? (
          <button type="button" onClick={apply}>
            {task === "purchase"
              ? "Apply to package"
              : task === "single"
                ? "Apply to single session"
                : "Give gift"}
          </button>
        ) : (
          code &&
          (revealed ? (
            <div className="stamp-code">
              Show reception only <b>{code}</b>
            </div>
          ) : (
            <button type="button" onClick={() => reveal(true)}>
              Show redemption code
            </button>
          ))
        )}
        <button type="button" className="stamp-later" onClick={close}>
          {revealed ? "Close" : "Use later"}
        </button>
      </div>
    </dialog>
  );
}

export function StampGifts({
  gifts,
  latestKey,
  zone,
  code,
}: {
  gifts: Reward[];
  latestKey?: string;
  zone?: string;
  code?: string;
}) {
  const [selected, select] = useState("");
  const active = gifts.find((g) => g.key === selected);
  const latest = gifts.find((g) => g.key === latestKey)?.key;
  useEffect(() => {
    if (!latest) return;
    const key = "beloyal-unlocked:" + latest;
    const timer = window.setTimeout(() => {
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, "1");
      } catch {
        /* Private browsing can block storage. */
      }
      select(latest);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [latest]);
  if (!gifts.length) return null;
  return (
    <>
      {gifts.map((g) => (
        <button
          type="button"
          className="saved-stamp"
          key={g.key}
          onClick={() => select(g.key)}
        >
          <Gift size={20} />
          <span>
            {g.name}
            <span>
              Stamp {g.stamp} · Use by {date(g.end, zone)}
            </span>
          </span>{" "}
          ›
        </button>
      ))}
      {active && (
        <GiftPopup
          key={active.key}
          gift={active}
          zone={zone}
          code={code}
          close={() => select("")}
        />
      )}
    </>
  );
}
