// Standalone preview transport. Nothing in this file runs in the Next application.
import { createRoot } from "react-dom/client";
import { useState } from "react";
import Hybrid from "../components/hybrid/Hybrid";
import { ClubCard } from "../components/hybrid/Card";
import { command, oja, rulesSchema, programmeProblem } from "../lib/hybrid/rules";
import { replay, type Entry, check, hasOpenStampCycle } from "../lib/hybrid/engine";
const ids = ["a", "b", "c"];
const users = ids.map((id, i) => ({
  id,
  name: ["Nour Hassan", "Laila Ali", "Maya Sami"][i],
  memberNumber: "BL-0000000" + i,
}));
const events: Entry[] = [];
let rules = oja,
  version = 0;
const zone = "Africa/Cairo";
function add(id: string, op: unknown) {
  const row = {
    who: id,
    op: command.parse(op),
    at: Date.now(),
    key: crypto.randomUUID(),
    actor: ["freeze", "resume", "extend"].includes(command.parse(op).kind)
      ? "Demo owner"
      : "Demo reception",
    branch: "studio",
    r: rules,
    zone,
  };
  replay([...events, row], row.at);
  events.push(row);
  version++;
  return row.key;
}
for (const id of ids) add(id, { kind: "join" });
for (let i = 0; i < 6; i++)
  add("a", { kind: "single", price: 450, repeat: true });
const target = add("b", { kind: "purchase", index: 2 });
for (let i = 0; i < 2; i++) add("b", { kind: "attend", target, repeat: true });

const transport: typeof fetch = async (_, init) => {
  try {
    if (init?.body) {
      const b = JSON.parse(String(init.body));
      check(b.version === version);
      if (b.action === "save") {
        const next = rulesSchema.parse(b.rules);
        const problem = programmeProblem(next);
        check(!problem, problem);
        const at = Date.now();
        if (rules.target !== next.target || JSON.stringify(rules.milestones) !== JSON.stringify(next.milestones)) {
          for (const [who,m] of replay(events,at)) if (hasOpenStampCycle(m,at)) {
            events.push({who, key:crypto.randomUUID(), at, actor:"Demo owner", branch:"Settings", zone,
              op:command.parse({kind:"notice",reason:"Stamp rules updated"}), r:next, stampRevision:true});
          }
        }
        rules = next;
        version++;
      } else {
        if (b.op.shop?.length || b.op.gifts?.length)
          check(b.code === "1234", "Use 1234 in the demo");
        if (b.op.kind === "refer") {
          const ref = users.find(
            (u, i) =>
              u.memberNumber === b.op.target ||
              b.op.target === "0100000000" + i,
          );
          check(ref && ref.id !== b.id, "Invalid referral code");
          b.op.target = ref.id;
        }
        const key = add(b.id, b.op);
        events.at(-1)!.key = b.key || key;
      }
      return Response.json({ ok: true });
    }
    const q = new Headers(init?.headers).get("x-member");
    const states = replay(events, Date.now());
    const members = users
      .filter((x) => !q || q === x.id.repeat(48))
      .map((u) => ({ ...u, m: states.get(u.id) }));
    check(members.length, "Use a sample QR only");
    return Response.json({
      members,
      locations: [{ id: "studio", name: "Demo studio" }],
      enabled: true,
      rules,
      admin: !q,
      pilates: true,
      version,
      zone,
      audit: events,
    });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Check your selection" },
      { status: 409 },
    );
  }
};
function Demo() {
  const [tab, go] = useState("Cards"),
    [platform, choose] = useState("Web"),
    [t, when] = useState(() => Date.now());
  const data = replay(events, t);
  return (
    <main style={{ maxWidth: 1100, margin: "auto" }}>
      <div className="hy">
        <small>OJA Pilates · Interactive review</small>
        <h2>Club membership</h2>
        <p>
          Synthetic members only. Changes stay in this tab until you reload. Use
          1234 for demo redemptions. In Reception try Nour for stamp gifts,
          Laila for early renewal or Maya for a new referral. Link Maya to Nour
          with 00000000 or 01000000000.
        </p>
        {["Cards", "Join & QR", "Owner", "Reception", "Studio"].map((k) => (
          <button
            key={k}
            className={tab === k ? "active" : ""}
            onClick={() => {
              when(Date.now());
              go(k);
            }}
          >
            {k}
          </button>
        ))}
        {tab === "Cards" && (
          <div>
            {["Web", "Apple Wallet", "Google Wallet"].map((k) => (
              <button
                key={k}
                className={platform === k ? "active" : ""}
                onClick={() => choose(k)}
              >
                {k}
              </button>
            ))}
          </div>
        )}
        {tab === "Reception" && (
          <p>
            Choose a member to simulate a QR scan.{" "}
            {users.map((x) => (
              <button
                key={x.id}
                onClick={() => {
                  const input =
                    document.querySelector<HTMLInputElement>("[name=qr]")!;
                  input.value = "BL:" + x.id.repeat(48);
                  input.form?.requestSubmit();
                }}
              >
                {x.name}
              </button>
            ))}
          </p>
        )}
      </div>
      {tab === "Cards" ? (
        <div
          style={{
            display: "flex",
            gap: 20,
            alignItems: "start",
            flexWrap: "wrap",
          }}
        >
          {users.map((x) => (
            <div
              key={x.id}
              style={{ width: "100%", maxWidth: 405, marginInline: "auto" }}
            >
              <div
                className="clubinfo"
                style={{ textAlign: "center", padding: 6 }}
              >
                <button
                  onClick={() => {
                    add(x.id, {
                      kind: "tier",
                      tier:
                        data.get(x.id)?.tier === "gold" ? "standard" : "gold",
                    });
                    when(Date.now());
                  }}
                >
                  Demo · Switch to{" "}
                  {data.get(x.id)?.tier === "gold" ? "Standard" : "Gold"}
                </button>
              </div>
              <ClubCard
                demo
                name={x.name}
                r={rules}
                m={data.get(x.id)!}
                now={t}
                token={x.id.repeat(48)}
                platform={platform}
                {...(platform === "Web"
                  ? {
                      code: "1234",
                      referral: "/join/oja?ref=" + x.memberNumber,
                    }
                  : {})}
              />
            </div>
          ))}
        </div>
      ) : tab === "Join & QR" ? (
        <section>
          <p className="hy">
            Test screenshots only. This QR points to the local test studio.
            Download the live poster from Join QR after release.
          </p>
          <div
            style={{
              display: "flex",
              gap: 22,
              flexWrap: "wrap",
              alignItems: "start",
              justifyContent: "center",
            }}
          >
            {["Join", "QR-Review"].map((name) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={name}
                alt={
                  name === "Join" ? "Mobile enrollment" : "Branch signup poster"
                }
                src={"OJA-" + name + ".png"}
                style={{ width: "100%", maxWidth: 390, borderRadius: 22 }}
              />
            ))}
          </div>
        </section>
      ) : (
        <Hybrid
          key={tab}
          transport={transport}
          scanner={tab === "Reception"}
          studio={tab === "Studio" ? "demo" : undefined}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Demo />);
