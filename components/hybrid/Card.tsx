"use client";
import { ribbon, champagnePaper, champagneSilk } from "@/lib/hybrid/ribbon";
import { pointSource, condition } from "@/lib/hybrid/bonus";
import { useState } from "react";
import QRCode from "react-qr-code";
import { available, balance, status, type Member } from "@/lib/hybrid/engine";
import { date, display, validity } from "@/lib/hybrid/display";
import type { Rules } from "@/lib/hybrid/rules";
import "./club.css";
export function ClubCard({
  m,
  r,
  name,
  token,
  referral,
  platform = "Web",
  now,
  zone,
  code,
  demo = false,
}: {
  m: Member;
  r: Rules;
  name: string;
  token: string;
  referral?: string;
  platform?: string;
  now: number;
  zone?: string;
  code?: string;
  demo?: boolean;
}) {
  const [copy, setCopy] = useState("Copy referral link");
  const d = display(m, r, now, zone);
  const goldBand = d.gold && d.logo === "/brands/oja/logo.jpg";
  const signature = goldBand && d.paper.toUpperCase()==="#EBD5A5" && d.ink.toUpperCase()==="#213F35";
  const band = goldBand && (
    <div role="img" aria-label={[d.detail,d.studioNote].join(". ")} style={{
      position:"relative",aspectRatio:"1125 / 369",containerType:"inline-size",
      background:`center / cover url("data:image/svg+xml,${encodeURIComponent(ribbon(true))}")`,
      margin:platform==="Apple Wallet"?"18px -24px":"16px 0",borderRadius:platform==="Apple Wallet"?0:14,
    }}>
      <span style={{position:"absolute",insetInline:"18%",top:"26%",transform:"translateY(-50%)",textAlign:"center",fontSize:"5.2cqw",color:"#163F34"}}>{d.detail}</span>
      {d.studioNote && <span style={{position:"absolute",insetInline:"19%",top:"69%",transform:"translateY(-50%)",textAlign:"center",textWrap:"balance",fontSize:d.studioNote.length>60?"2.65cqw":"3.5cqw",color:"#214637",lineHeight:1.2,overflowWrap:"anywhere"}}>{d.studioNote}</span>}
    </div>
  );
  if (platform === "Apple Wallet") {
    const oja = d.logo === "/brands/oja/logo.jpg";
    const champagne = signature;
    const background = champagne ? champagnePaper : d.paper,
      color = champagne ? "#12392F" : d.ink;
    const ink = oja && d.gold ? "#F8D996" : color;
    const total = d.gold ? (d.pack?.sessions ?? 0) : d.target,
      filled = d.gold ? total - (d.pack?.used ?? 0) : m.stamps;
    const grid = oja && !d.gold && total >= 7 && total <= 12;
    return (
      <div className="club">
        <article style={{ background, color }}>
          <header>
            {d.logo ? (
              <div
                role="img"
                aria-label="Club logo"
                style={{
                  width: 80,
                  height: 42,
                  background: "center / contain no-repeat url(" + d.logo + ")",
                  ...(oja
                    ? {
                        mixBlendMode: "multiply",
                        filter: champagne
                          ? "grayscale(1) contrast(1.6)"
                          : "none",
                      }
                    : {}),
                }}
              />
            ) : (
              <span />
            )}
            <div style={{ textAlign: "right" }}>
              <small>{oja ? d.title.replace(/^OJA\s+/i, "") : d.title}</small>
              <p>
                {d.value} {d.gold ? "pts" : "stamps"}
              </p>
            </div>
          </header>
          {band || <div style={{ textAlign: "center", paddingBlock: 28, ...(grid ? {display:"flex",flexDirection:"column" as const} : {}) }}>
            <small style={{visibility:oja && d.gold ? "hidden":"visible"}}>
              {d.gold
                ? "Package balance"
                : m.stamps === total
                  ? "Stamp card"
                  : d.stampGoal?.caption ?? "Next reward"}
            </small>
            <p style={{ fontSize: oja ? 16 : 19, marginBlock: 12 }}>{d.stampGoal?.name ?? d.detail}</p>
            {grid && d.skippedFirst && <small>{d.skippedFirst}</small>}
            <div style={grid ? {
              order:-1, display:"grid", gridTemplateColumns:`repeat(${Math.ceil(total/2)},1fr)`,
              gap: "10px 0", justifyItems:"center", margin:"0 -24px 16px",padding:"16px 48px",
              backgroundImage:`url("data:image/svg+xml,${encodeURIComponent(ribbon(false))}")`,backgroundSize:"100% 100%"
            } : {display:"flex",gap:4}}>
              {total > 12 ? (
                <progress
                  style={{ width: "100%", accentColor: ink }}
                  value={filled}
                  max={total}
                />
              ) : (
                Array.from({ length: total }, (_, i) => (
                  <span
                    key={i}
                    style={{
                      flex: 1,
                      borderRadius: 8,
                      fontSize: 13,
                      height: d.gold ? 6 : grid ? 28 : 22,
                      ...(grid ? {width:28,lineHeight:"28px",borderRadius:10,fontSize:17} : {}),
                      background: grid ? (i < filled ? "#FFFFEB":"transparent") : i < filled ? ink : ink + "33",
                      border:grid?"1.5px solid #FFFFEBaa":undefined,
                      color: grid ? (i < filled ? "#12392F":"#FFFFEB") : i < filled ? (oja && d.gold ? "#20473B":background) : ink,
                    }}
                  >
                    {!d.gold &&
                      (d.rewards.some((g) => g.stamp === i + 1)
                        ? "✧"
                        : i < filled
                          ? "✓"
                          : grid ? "" : "–")}
                  </span>
                ))
              )}
            </div>
          </div>}
          <header>
            <div>
              <small>Member</small>
              <p>{name}</p>
            </div>
            <div style={{ textAlign: "right" }}>
              <small>{d.expiryLabel}</small>
              <p>{d.expiry}</p>
            </div>
          </header>
          <div className="code">
            <QRCode size={136} value={"BL:" + token} />
          </div>
        </article>
      </div>
    );
  }
  const google = platform === "Google Wallet";
  return (
    <div className="club">
      <article
        className={d.gold && platform === "Web" ? "gold-card" : undefined}
        style={{
          background: google ? r.standard.paper : signature ? champagneSilk : d.paper,
          color: google ? r.standard.ink : d.ink,
        }}
      >
        <header>
          {d.logo ? (
            <div
              role="img"
              className={
                d.logo === "/brands/oja/logo.jpg" && d.paper === "#EBD5A5"
                  ? "wordmark"
                  : undefined
              }
              aria-label="Club logo"
              style={{
                background: "center / contain no-repeat url(" + d.logo + ")",
                width: 120,
                height: 65,
                borderRadius: 9,
              }}
            />
          ) : (
            <span />
          )}
          <small>
            {platform === "Web" ? "Membership" : platform + " preview"}
          </small>
        </header>
        <h2 aria-live="polite" aria-atomic="true">
          {d.title}
        </h2>
        <p>{name}</p>
        {google && d.logo === "/brands/oja/logo.jpg" && (
          <div
            aria-label={d.title}
            style={{
              marginTop: 16,
              aspectRatio: "1032 / 336",
              background:
                "center / cover url(/brands/oja/" +
                (d.gold ? "gold" : "standard") +
                "-club-v2.png)",
            }}
          />
        )}
        <section
          style={{
            borderColor: d.accent,
            ...(google
              ? {
                  background: d.paper,
                  color: d.ink,
                  padding: 18,
                  borderRadius: 16,
                }
              : {}),
          }}
        >
          <small>{d.label}</small>
          <strong>{d.value}</strong>
          {platform !== "Google Wallet" && (
            <div className="stamp-window" aria-hidden={d.gold}>
              <div className="stamp-grid">
                <div className="poses">
                  {Array.from(
                    { length: Math.min(30, Math.max(0, d.target)) },
                    (_, i) => {
                      const reward = d.rewards.some((g) => g.stamp === i + 1),
                        done = i < m.stamps;
                      return (
                        <div
                          key={i}
                          style={{
                            color: done ? d.paper : d.ink,
                            background: done ? d.ink : d.accent + "39",
                            borderRadius: "50% 50% 8px 8px",
                          }}
                        >
                          <svg
                            viewBox="0 0 40 36"
                            width="34"
                            height="32"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            aria-hidden
                          >
                            {reward ? (
                              <path
                                d="M20 5Q21 17 34 18Q21 19 20 32Q19 19 6 18Q19 17 20 5Z"
                                fill="currentColor"
                              />
                            ) : (
                              <>
                                <circle cx="10" cy="11" r="3" />
                                <path d="M6 28H35M11 17Q22 40 32 6M13 18L26 16" />
                              </>
                            )}
                          </svg>
                          {i + 1}
                        </div>
                      );
                    },
                  )}
                </div>
              </div>
            </div>
          )}
          <div className="terms">
            {(!band || google) && <p>{d.detail}</p>}
            {google && d.studioNote && <p>{d.studioNote}</p>}
            <p>
              {d.expiryLabel} · {d.expiry}
            </p>
          </div>
        </section>
        {!google && band}
        <div className="code">
          <QRCode
            fgColor={d.logo === "/brands/oja/logo.jpg" ? "#183A30" : "#000000"}
            size={136}
            value={"BL:" + token}
          />
        </div>
      </article>
      {referral && (
        <div className="clubinfo">
          <b>
            {balance(m, now)} points · {m.stamps} stamps
          </b>
          {available(m, now).map((g) => (
            <p key={g.key}>
              {g.name} · until {date(g.end, zone)}
            </p>
          ))}
          {m.packs.map((p) => (
            <p key={p.key}>
              {status(p, now)} · {p.sessions - p.used}/{p.sessions} sessions ·{" "}
              {validity(p, zone)}
            </p>
          ))}
          {code && (
            <details>
              <summary>Show redemption code</summary>
              <b>{code}</b>
              <p>
                Show only at checkout. Refresh for a new code if it expires.
              </p>
            </details>
          )}
          <details>
            <summary>Points & expiry</summary>
            {m.lots
              .filter((l) => l.end > now && l.left)
              .sort((a, b) => a.end - b.end)
              .map((l) => (
                <p key={l.key}>
                  {pointSource(l.source)} · {l.left} points ·{" "}
                  {date(l.end, zone)}
                </p>
              ))}
          </details>
          <details>
            <summary>Rewards store</summary>
            {r.shop
              .filter((s) => s.enabled)
              .map((s, i) => (
                <p key={i}>
                  {s.cost} pts · {s.name}
                </p>
              ))}
          </details>
          <details>
            <summary>Visit & purchase history</summary>
            {[...m.history].reverse().map((h) => (
              <p key={h.key}>
                {date(h.at, zone)} · {h.kind} {h.paid > 0 && h.paid + " EGP"}
              </p>
            ))}
          </details>
          <h3>Invite a friend</h3>
          <p>Share this referral code before their first visit.</p>
          <b style={{ fontSize: 22, letterSpacing: 2 }}>
            {referral.split("ref=").at(-1)?.replace(/^BL-/, "")}
          </b>
          {r.bonuses
            .filter((b) => b.enabled && b.kind.startsWith("friend"))
            .map((b) => (
              <p key={b.kind}>
                +{b.amount} points · {condition(b)}
              </p>
            ))}
          {!demo && (
            <button
              type="button"
              onClick={() =>
                navigator.clipboard.writeText(location.origin + referral).then(
                  () => setCopy("Referral link copied"),
                  () => setCopy("Copy failed · retry"),
                )
              }
            >
              {copy}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
