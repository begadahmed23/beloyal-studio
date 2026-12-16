const { test } = process.getBuiltinModule("node:test"),
  a = process.getBuiltinModule("node:assert/strict");
const ts = module.require("typescript"),
  fs = process.getBuiltinModule("fs");
function moduleAt(name) {
  const out = {};
  new Function(
    "exports",
    "require",
    ts.transpileModule(fs.readFileSync("lib/hybrid/" + name + ".ts", "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
  )(out, require);
  return out;
}
const { replay, available, balance, day, status } = moduleAt("engine"),
  { oja, command, rulesSchema } = moduleAt("rules");
const t = Date.parse("2026-01-01T10:00Z");
function setup(r = oja) {
  const rows = [];
  return {
    rows,
    add(kind, data = {}, at = t, who = "a") {
      const entry = {
        op: command.parse({ kind, repeat: true, ...data }),
        who,
        actor: "staff",
        branch: "main",
        key: "e" + rows.length,
        r,
        zone: "Africa/Cairo",
        at,
      };
      const state = replay([...rows, entry], at);
      rows.push(entry);
      return state.get(who);
    },
    read: (at = t, id = "a") => replay(rows, at).get(id),
  };
}
test("Standard, milestones, ten plus one, cycle expiry, reversal", () => {
  const s = setup();
  a.equal(s.add("join").tier, "standard");
  for (let i = 0; i < 10; i++) s.add("single", { price: 500 });
  const gifts = available(s.read(), t);
  a.equal(gifts.length, 4);
  a.equal(s.add("redeem", { gifts: [gifts[1].key] }).stamps, 10);
  a.equal(s.add("single", { price: 300 }, t + day).stamps, 1);
  a.equal(available(s.read(t + day), t + day).length, 3);
  a.equal(available(s.read(t + 120 * day), t + 120 * day).length, 0);
  a.equal(s.read(t + 121 * day).stamps, 0);
  a.equal(
    s.add("reverse", { target: "e12", reason: "error" }, t + day).stamps,
    10,
  );
  a.throws(() => s.add("reverse", { target: "e12", reason: "error" }));
});
test("OJA discount, Gold, switch, active and queued, early upgrade, expiry, duplicate visit", () => {
  rulesSchema.parse(oja);
  const s = setup();
  for (let i = 0; i < 3; i++) s.add("single", { price: 300 });
  const m = s.add("purchase", { index: 2, gifts: ["e2:stamp"] });
  a.equal(m.packs[0].paid, 3060);
  a.equal(balance(m, t), 440);
  a.equal(m.tier, "gold");
  a.equal(s.add("single", { price: 300 }).tier, "standard");
  a.equal(s.add("attend", { target: "e3" }).tier, "gold");
  a.throws(() => s.add("attend", { target: "e3", repeat: false }));
  const n = s.add("purchase", { index: 3 });
  a.equal(n.packs[1].bonus + n.packs[1].points, 680);
  a.equal(n.packs[1].start, 0);
  a.throws(() => s.add("purchase", { index: 4 }));
  a.equal(n.stamps, 4);
  a.equal(status(s.read(t + 31 * day).packs[0], t + 31 * day), "Expired");
  a.equal(
    s.add("attend", { target: "e6" }, t + 32 * day).packs[1].end,
    t + 92 * day,
  );
  a.equal(s.read(t + 100 * day).tier, "gold");
});
test("Cairo calendar, package attendance only, monthly carry across packages, reverse milestone", () => {
  const s = setup({ ...oja, queueOnVisit: false });
  s.add("purchase", { index: 2 });
  s.add("purchase", { index: 3 });
  for (let i = 0; i < 8; i++) s.add("attend", { target: "e0" });
  a.equal(s.read().packs[1].start, t);
  a.equal(s.read().lots.at(-1).source, "monthly8");
  for (let i = 0; i < 4; i++)
    s.add("attend", { target: "e1" }, Date.parse("2026-01-31T21:59Z"));
  a.equal(s.read().lots.at(-1).source, "monthly12");
  s.add(
    "reverse",
    { reason: "wrong visit", target: "e13" },
    Date.parse("2026-01-31T21:59Z"),
  );
  const m = s.add("attend", { target: "e1" }, Date.parse("2026-01-31T22:00Z"));
  a.equal(m.visits.at(-1).date, "2026-02-01");
  a.equal(m.lots.at(-1).source, "monthly8");
});
test("Referral link, no signup bonus, circular rejection, first full price and qualifying package", () => {
  const s = setup();
  s.add("join", { target: "b" });
  a.equal(balance(s.read(t, "b"), t), 0);
  a.throws(() => s.add("refer", { target: "a" }, t, "b"));
  s.add("single", { price: 250, discount: 10 });
  s.add("single", { price: 250 });
  s.add("single", { price: 250 });
  s.add("purchase", { index: 2 });
  a.equal(balance(s.read(t, "b"), t), 400);
  s.add("reverse", { target: "e4", reason: "refund" });
  a.equal(balance(s.read(t, "b"), t), 100);
});
test("FIFO, original lifetime, spent-credit protection, reverse redemption then refund", () => {
  const s = setup();
  s.add("purchase", { index: 0 });
  s.add("purchase", { index: 2, shop: [0] }, t + day);
  a.deepEqual(
    s.read().lots.map((l) => l.left),
    [0, 80, 340, 100, 100],
  );
  a.equal(balance(s.read(t + 365 * day), t + 365 * day), 540);
  a.throws(() => s.add("reverse", { target: "e0", reason: "refund" }, t + day));
  a.throws(() => s.add("redeem", { shop: [4] }, t + day));
  a.throws(() => s.add("redeem", { shop: [4] }, t + 370 * day));
  s.add("reverse", { target: "e1", reason: "refund" }, t + day);
  a.equal(
    balance(
      s.add("reverse", { target: "e0", reason: "refund" }, t + day),
      t + day,
    ),
    0,
  );
});
test("Renewal activates on expiry without transferring any sessions", () => {
  const s = setup({ ...oja, queueOnVisit: false });
  s.add("purchase", { index: 0 });
  s.add("purchase", { index: 4 }, t + day);
  const m = s.read(t + 31 * day);
  a.equal(m.packs[1].start, t + 30 * day);
  a.equal(m.packs[1].used, 0);
  a.equal(m.packs[1].sessions, 16);
  a.equal(
    m.packs.filter((p) => status(p, t + 31 * day) === "Active").length,
    1,
  );
});
test("Manual switch preserves old gifts and balances, first discount cannot repeat", () => {
  const s = setup();
  for (let i = 0; i < 5; i++) s.add("single", { price: 300 });
  s.add("purchase", { index: 0, gifts: ["e2:stamp"] });
  const m = s.add("tier", { tier: "standard" });
  a.equal(m.stamps, 5);
  a.equal(balance(m, t), 280);
  a.equal(available(m, t).length, 1);
  a.throws(() => s.add("purchase", { index: 1, gifts: ["e2:stamp"] }));
  a.equal(s.add("redeem", { gifts: ["e4:stamp"] }).stamps, 5);
  a.throws(() => s.add("redeem", { gifts: ["e4:stamp"] }));
});
test("First-visit policy, welcome stamp and no early completion bonus unless configured", () => {
  const s = setup({ ...oja, firstOnVisit: true, welcomeOnJoin: true });
  a.equal(s.add("join").stamps, 1);
  a.equal(s.add("purchase", { index: 0 }).packs[0].start, 0);
  for (let i = 0; i < 4; i++) s.add("attend", { target: "e1" }, t + 5 * day);
  const m = s.add("purchase", { index: 0 }, t + 6 * day);
  a.equal(m.packs[0].start, t + 5 * day);
  a.equal(m.packs[1].bonus, 0);
});
test("Reversing a spent bonus requires undoing dependent gifts", () => {
  const s = setup();
  s.add("purchase", { index: 4 });
  s.add("redeem", { shop: [4] });
  a.throws(() => s.add("reverse", { target: "e0", reason: "error" }));
  s.add("reverse", { target: "e1", reason: "returned" });
  a.equal(balance(s.read(), t), 700);
});
