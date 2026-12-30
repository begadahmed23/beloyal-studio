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
  )(out, (id) => (id.startsWith("./") || id.startsWith("../business/") ? moduleAt(id.startsWith("./") ? id.slice(2) : id) : module.require(id)));
  return out;
}
const { replay, available, balance, day, status, hasOpenStampCycle } = moduleAt("engine"),
  { oja, command, rulesSchema } = moduleAt("rules");
const t = Date.parse("2026-01-01T10:00Z");
function setup(r = oja, standardReferralStamps = false) {
  const rows = [];
  return {
    rows,
    changeRules(next) { r = rulesSchema.parse(next); },
    reviseRules(next, at = t) {
      r = rulesSchema.parse(next);
      const before = replay(rows, at);
      for (const [who,m] of before) if (hasOpenStampCycle(m,at)) rows.push({
        key:"e"+rows.length, who, at, actor:"owner", branch:"Settings", zone:"Africa/Cairo",
        stampRevision:true, op:command.parse({kind:"notice",reason:"Stamp rules updated"}),r,
      });
      return replay(rows,at);
    },
    add(kind, data = {}, at = t, who = "a") {
      const entry = {
        ...(standardReferralStamps ? {standardReferralStamps} : {}),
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
    t + 77 * day,
  );
  a.equal(s.read(t + 100 * day).tier, "gold");
});
test("Cairo calendar, package attendance only, monthly carry across packages, reverse milestone", () => {
  const s = setup({ ...oja, queueOnVisit: false });
  s.add("purchase", { index: 2 });
  s.add("attend", { target: "e0" });
  s.add("purchase", { index: 3 });
  for (let i = 0; i < 7; i++) s.add("attend", { target: "e0" });
  a.equal(s.read().packs[1].start, t);
  a.equal(s.read().lots.at(-1).source, "monthly8");
  for (let i = 0; i < 4; i++)
    s.add("attend", { target: "e2" }, Date.parse("2026-01-31T21:59Z"));
  a.equal(s.read().lots.at(-1).source, "monthly12");
  s.add(
    "reverse",
    { reason: "wrong visit", target: "e13" },
    Date.parse("2026-01-31T21:59Z"),
  );
  const m = s.add("attend", { target: "e2" }, Date.parse("2026-01-31T22:00Z"));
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
  s.add("attend", { target: "e0" });
  s.add("purchase", { index: 2, shop: [0] }, t + day);
  a.deepEqual(
    s.read().lots.map((l) => l.left),
    [0, 80, 340, 100, 100],
  );
  a.equal(balance(s.read(t + 365 * day), t + 365 * day), 540);
  a.throws(() => s.add("reverse", { target: "e0", reason: "refund" }, t + day));
  a.throws(() => s.add("redeem", { shop: [4] }, t + day));
  a.throws(() => s.add("redeem", { shop: [4] }, t + 370 * day));
  s.add("reverse", { target: "e2", reason: "refund" }, t + day);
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
  s.add("attend", { target: "e0" });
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
test("First-visit policy, welcome stamp and no early completion bonus", () => {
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
const { display } = moduleAt("display"),
  { reminders } = moduleAt("reminders");
test("All OJA terms snapshot at sale, no clock or reminder until first attendance", () => {
  a.deepEqual(
    oja.packages.map((p) => p.days),
    [30, 30, 30, 45, 60, 60],
  );
  for (const [index, p] of oja.packages.entries()) {
    const s = setup();
    const m = s.add("purchase", { index });
    a.equal(status(m.packs[0], t), "Awaiting activation");
    a.equal(m.packs[0].end, 0);
    a.equal(display(m, oja, t).expiry, "Awaiting activation");
    a.equal(display(m, oja, t).expiryLabel, "Expires");
    a.equal(display(m, oja, t).detail, p.sessions+" sessions left");
    a.equal(reminders(m, oja, t, "Africa/Cairo").length, 0);
    a.equal(s.read(t + 200 * day).packs[0].used, 0);
    const start = t + 200 * day;
    const rows = [
      ...s.rows,
      {
        ...s.rows[0],
        key: "session",
        at: start,
        op: command.parse({ kind: "attend", target: "e0" }),
        r: { ...oja, packages: [{ ...p, days: 99 }] },
      },
    ];
    const n = replay(rows, start).get("a");
    a.equal(n.packs[0].used, 1);
    a.equal(n.packs[0].end, start + p.days * day);
    a.equal(display(n,oja,start).detail,(p.sessions-1)+" sessions left");
    a.ok(display(n,oja,start).offer);
    a.equal(display(n,oja,start).expiry,moduleAt("display").date(start+p.days*day));
    a.equal(n.packs[0].start, start);
    a.equal(n.stamps, 0);
    a.match(n.message, /activated/);
  }
});
test("Completing releases a queue without starting it. Completion removes the early bonus only", () => {
  for (const early of [false, true]) {
    const s = setup();
    s.add("purchase", { index: 0 });
    s.add("attend", { target: "e0" });
    if (early)
      a.equal(status(s.add("purchase", { index: 3 }).packs[1], t), "Queued");
    for (let i = 0; i < 3; i++) s.add("attend", { target: "e0" });
    if (!early) s.add("purchase", { index: 3 });
    const n = s.read(t + 90 * day).packs[1];
    a.equal(n.bonus, early ? 200 : 100);
    a.equal(status(n, t + 90 * day), "Awaiting activation");
    a.equal(n.start, 0);
    const m = s.add("attend", { target: n.key }, t + 100 * day);
    a.equal(m.packs[1].end, t + 145 * day);
    a.equal(m.packs[1].used, 1);
  }
});
test("Expiry boundary excludes early renewal and does not transfer unused sessions", () => {
  const s = setup();
  s.add("purchase", { index: 2 });
  s.add("attend", { target: "e0" });
  const m = s.add("purchase", { index: 3 }, t + 30 * day);
  a.equal(m.packs[1].bonus, 100);
  a.equal(m.packs[1].used, 0);
  a.throws(() => s.add("attend", { target: "e0" }, t + 30 * day));
});
test("Paused packages hold their slot beyond expiry. Extensions and exact resume interval are audited", () => {
  const s = setup(),
    target = "e0",
    reason = "Owner approved";
  s.add("purchase", { index: 0 });
  a.throws(() => s.add("freeze", { target, reason }));
  s.add("attend", { target });
  s.add("purchase", { index: 2 });
  s.add("freeze",{target});
  s.add("resume",{target});
  a.throws(() => s.add("extend", { target, reason, days: 0 }));
  s.add("freeze", { target, reason }, t + 27 * day);
  const later = t + 70 * day + 123456;
  const frozen = s.read(later);
  a.equal(status(frozen.packs[0], later), "Frozen");
  a.equal(status(frozen.packs[1], later), "Queued");
  a.ok(display(frozen,oja,later).offer);
  a.match(display(frozen, oja, later).expiry, /Paused/);
  a.equal(reminders(frozen, oja, later, "Africa/Cairo").length, 0);
  for (const key of [target, "e2"])
    a.throws(() => s.add("attend", { target: key }, later));
  a.throws(() => s.add("freeze", { target, reason }, later));
  const extended = s.add("extend", { target, reason, days: 2 }, later);
  a.equal(extended.history.at(-1).originalEnd, t + 30 * day);
  a.equal(extended.history.at(-1).adjustedEnd, t + 32 * day);
  const resumed = s.add("resume", { target, reason }, later);
  a.equal(resumed.packs[0].end, later + 5 * day);
  a.equal(resumed.history.at(-1).frozenMs, 43 * day + 123456);
  a.equal(resumed.history.at(-1).adjustedEnd, later + 5 * day);
  a.equal(resumed.packs[1].start, 0);
  a.throws(() => s.add("resume", { target, reason }, later));
  a.equal(s.add("attend", { target }, later).packs[0].used, 2);
  a.equal(
    status(s.read(later + 5 * day).packs[1], later + 5 * day),
    "Awaiting activation",
  );
});
test("Exceptions off, expired targets, completed packages and repeated adjustments", () => {
  for (const enabled of [false, true]) {
    const s = setup({ ...oja, packageExceptions: enabled }),
      args = { target: "e0", reason: "Owner decision" };
    s.add("purchase", { index: 0 });
    s.add("attend", args);
    if (enabled) {
      s.add("extend", { ...args, days: 1 });
      s.add("extend", { ...args, days: 2 });
      a.equal(s.read().packs[0].end, t + 33 * day);
    } else a.throws(() => s.add("extend", { ...args, days: 1 }));
    a.throws(() => s.add("freeze", args, t + 34 * day));
    for (let i = 0; i < 3; i++) s.add("attend", args);
    a.throws(() => s.add("extend", { ...args, days: 1 }));
  }
});

test("OJA preset matches only new Hybrid Pilates accounts by exact business name", () => {
  const { matchesOjaPreset } = moduleAt("preset");
  for (const name of ["OJA", " oJa ", "OJA   Pilates"]) {
    a.ok(matchesOjaPreset("PILATES", "HYBRID", name));
  }
  for (const name of ["OJA Fitness", "Moja", "OJA Pilates 2", ""]) {
    a.equal(matchesOjaPreset("PILATES", "HYBRID", name), false);
  }
  for (const mode of ["STAMPS", "POINTS"]) {
    a.equal(matchesOjaPreset("PILATES", mode, "OJA"), false);
  }
  a.equal(matchesOjaPreset("CAFE", "HYBRID", "OJA"), false);
  a.equal(moduleAt("rules").starter.packages.length, 0);
});

test("Live card watches expire and cannot be reused across members or forged",()=>{
 const {signWatch,verifyWatch}=moduleAt("live")
 const before=process.env.BETTER_AUTH_SECRET
 try {
  process.env.BETTER_AUTH_SECRET="test-only-secret"
  const token="a".repeat(48), watch=signWatch(token,t,t)
  a.equal(verifyWatch(token,watch,t+1250).revision,t)
  a.equal(verifyWatch("b".repeat(48),watch,t),null)
  a.equal(verifyWatch(token,watch.replace(String(t),String(t+1)),t),null)
  a.equal(verifyWatch(token,watch,t+30001),null)
  a.equal(verifyWatch(token,null,t),null)
 }finally{
  if(before===undefined)delete process.env.BETTER_AUTH_SECRET
  else process.env.BETTER_AUTH_SECRET=before
 }
})

test("Reception accepts local, international and Arabic phone digits. Public referrals use codes only",()=>{
 const {referralTarget}=moduleAt("referral")
 for(const value of [" 01ab23cd ","BL-01AB23CD","bl01ab23cd"])a.equal(referralTarget(value),"BL-01AB23CD")
 for(const phone of ["01000000000","+20 100 000 0000","٠١٠٠٠٠٠٠٠٠٠"]){
  a.equal(referralTarget(phone),"")
  a.equal(referralTarget(phone,true),"01000000000")
 }
 for(const bad of ["1234","BL-0000000G","01234abcd123456"]) a.equal(referralTarget(bad,true),"")
})
test("Displayed points agree with discounted first, early upgrade and expired renewal receipts",()=>{
 const {packageEarnings,empty}=moduleAt("engine")
 const s=setup()
 a.equal(packageEarnings(empty(),oja,oja.packages[2],t).total,440)
 let m=s.add("purchase",{index:2,discount:340})
 a.equal(balance(m,t),440)
 m=s.add("attend",{target:"e0"})
 const quote=packageEarnings(m,oja,oja.packages[3],t)
 a.equal(quote.total,680)
 a.equal(packageEarnings(m,oja,oja.packages[3],t+31*day).total,580)
 m=s.add("purchase",{index:3})
 a.equal(m.packs[1].bonus+m.packs[1].points,quote.total)
})
test("Stamp handover preserves progress, rejects a second use and separates discount checkout",()=>{
 const s=setup()
 for(let i=0;i<5;i++)s.add("single",{price:400})
 const [discount,socks]=available(s.read(),t)
 a.equal(socks.stamp,5)
 a.throws(()=>s.add("redeem",{gifts:[discount.key]}))
 a.equal(s.add("redeem",{gifts:[socks.key]}).stamps,5)
 a.throws(()=>s.add("redeem",{gifts:[socks.key]}))
 a.equal(s.add("purchase",{gifts:[discount.key],index:2}).packs[0].paid,3060)
})

test("Reception awards require a reason and share one daily cap per member across staff",()=>{
 const {receptionRemaining}=moduleAt("engine")
 const s=setup()
 a.throws(()=>s.add("award",{amount:1}))
 a.throws(()=>s.add("award",{amount:-1,reason:"Invalid"}))
 const m=s.add("award",{amount:60,reason:"Studio promotion"})
 a.equal(balance(m,t),60)
 a.equal(receptionRemaining(m,oja,t,"Africa/Cairo"),40)
 a.throws(()=>s.add("award",{amount:41,reason:"Too high"}))
 s.add("award",{amount:40,reason:"Extra"})
 a.equal(balance(s.add("purchase",{index:2}),t),540)
 a.equal(receptionRemaining(s.read(),oja,t+day,"Africa/Cairo"),100)
 a.throws(()=>setup({...oja,receptionDailyLimit:0}).add("award",{amount:1,reason:"Off"}))
 a.equal(moduleAt("rules").starter.receptionDailyLimit,0)
})

test("Discount units and limits follow the reward type",()=>{
 const {discountUnit, validDiscounts}=moduleAt("rules");
 a.deepEqual(oja.shop.map(x=>discountUnit(x.type)),["EGP","EGP","%","EGP","","","EGP","",""]);
 a.ok(validDiscounts(oja));
 for(const [type,value,expected] of [["friend",101,false],["single",100,false],["first",10,true],["package",750,true],["package",0,false],["socks",0,true]]){
   a.equal(validDiscounts({...oja,shop:[{type,value,enabled:true}]}),expected);
 }
});
test("Each OJA package first activates on attendance even after a long wait",()=>{
 oja.packages.forEach((p,index)=>{
 const s=setup(),start=t+80*day;
 const before=s.add("purchase",{index}).packs[0];
 a.equal(before.start,0);
 const after=s.add("attend",{target:before.key},start).packs[0];
 a.equal(after.start,start);a.equal(after.used,1);
 a.equal(after.end,start+[30,30,30,45,60,60][index]*day);
 });
});

test("OJA shows all four milestones after Gold without repeating the first-package discount",()=>{
 const s=setup();
 s.add("purchase",{index:0});
 let m=s.add("tier",{tier:"standard"});
 for(let i=0;i<=10;i++){
   const card=display(m,oja,t);
   a.deepEqual(card.rewards.map(g=>g.stamp),[3,5,8,10]);
   const next=oja.milestones.find(g=>g.stamp>i);
   a.equal(card.detail,next?"Stamp "+next.stamp+" · "+next.name:"Cycle complete");
   a.equal(m.gifts.some(g=>g.type==="first"),false);
   if(i<10)m=s.add("single",{price:300});
 }
});

test("Historical Standard referrals retain their original points without switching tiers",()=>{
 const s=setup();
 s.add("single",{price:300},t,"b");
 s.add("join",{target:"b"});
 a.equal(balance(s.read(t,"b"),t),0);
 s.add("single",{price:300});
 a.equal(balance(s.read(t,"b"),t),100);
 s.add("purchase",{index:2});
 const ref=s.read(t,"b");
 a.equal(ref.tier,"standard");
 a.equal(ref.stamps,1);
 a.equal(balance(ref,t),400);
});

test("Pasted referrals must match in full, with phone lookup reserved for staff",()=>{
  const {referralTarget}=moduleAt("referral");
  a.equal(referralTarget("  bl-abcd1234\n"),"BL-ABCD1234");
  for(const raw of ["BL-ABCD1234 extra", "BL-ABCD1234"+" ".repeat(200), "abcd1234\u200b", "<b>ABCD1234</b>"]){
    a.equal(referralTarget(raw),"");
    a.equal(referralTarget(raw,true),"");
  }
  a.equal(referralTarget("+20 100 000 0000"),"");
  a.equal(referralTarget("+20 100 000 0000",true),"01000000000");
});

test("Gold counts down without stamp markers and keeps the note stable between visits",()=>{
  const s=setup();
  s.add("purchase",{index:0});
  for(let i=0;i<4;i++){
    const at=t+i*day;
    const m=s.add("attend",{target:"e0"},at);
    const card=display(m,oja,at);
    a.equal(card.studioNote,display(m,oja,at+1).studioNote);
    if(i===2) a.equal(card.detail,"1 session left");
    if(i===3) a.equal(card.detail,"No active package");
  }
});

test("Gold shows the highest affordable enabled reward and shortfalls",()=>{
 const {bestReward}=moduleAt("display");
 a.equal(bestReward(oja.shop,680).name,"Free pair of grip socks");
 a.equal(bestReward(oja.shop,199).caption,"1 more point to unlock");
 a.equal(bestReward(oja.shop,400).caption,"For 400 pts, get");
 a.equal(bestReward(oja.shop.filter(x=>x.enabled).map(x=>({...x,enabled:x.cost!==650})),680).name,"EGP 300 off next package");
 a.equal(bestReward([],500),undefined);
 const s=setup(),m=s.add("purchase",{index:2});
 a.equal(display(m,oja,t).offer.name,"EGP 200 off next package");
 a.match(display(m,oja,t+370*day).offer.caption,/200 more points/);
});

test("OJA explains each reward in a compact sentence, including the 580-point balance",()=>{
 const member=setup().add("purchase",{index:3});
 a.equal(display(member,oja,t).studioNote,"For 500 pts, get 50% off a friend’s first session");
 for(const item of oja.shop){
   const m={...member,lots:[{...member.lots[0],left:item.cost,total:item.cost}]};
   const card=display(m,oja,t);
   a.equal(card.offer.name,item.name);
   a.ok(card.studioNote.startsWith("For "+item.cost.toLocaleString("en-US")+" pts, get "));
   a.ok(card.studioNote.length<=60);
 }
});

test("Member QR binds one reward to the shop, member, balance revision and checkout", () => {
  const { issueReward, verifyReward } = moduleAt("reward-qr");
  const before = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "fixture-only";
  try {
    const card = { id: "a", memberNumber: "BL-ABCD0123", updatedAt: new Date(t) };
    for (const [index,kind] of [[0,"purchase"],[2,"redeem"],[4,"redeem"]]) {
      const qr = issueReward("oja", card, oja, index, t);
      const op = command.parse({ kind, shop: [index] });
      const verify = (changes = {}) => verifyReward(qr,"oja",card,oja,{...op,...changes},t+1);
      a.ok(verifyReward(qr,"oja",card,oja,undefined,t));
      a.ok(verify());
      a.equal(verify({shop:[index,1]}),false);
      a.equal(verify({shop:[1]}),false);
      a.equal(verify({kind:"single"}),false);
      a.equal(verify({gifts:["extra"]}),false);
      a.equal(verifyReward(qr,"other",card,oja,op,t),false);
      a.equal(verifyReward(qr,"oja",{...card,updatedAt:new Date(t+1)},oja,op,t),false);
      a.equal(verifyReward(qr,"oja",{...card,id:"b"},oja,op,t),false);
      a.equal(verifyReward(qr,"oja",card,oja,op,t+300000),false);
      a.equal(verifyReward(qr.replace(String(t+300000),String(t+299999)),"oja",card,oja,op,t),false);
      const changed = structuredClone(oja);
      changed.shop[index].cost++;
      a.equal(verifyReward(qr,"oja",card,changed,op,t),false);
    }
  } finally {
    if (before === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = before;
  }
});

test("Hybrid campaigns use visits, unspent rewards and active package expiry", () => {
  const { hybridAudience } = moduleAt("audience");
  const m = moduleAt("engine").empty();
  const read = () => hybridAudience(m, oja, t);
  a.deepEqual(read(), {lastVisit:null,tier:"standard",ready:false,expiring:false});
  m.visits.push({at:t-1234});
  m.tier="gold";
  m.packs.push({start:t-1,end:t+7*day,sessions:4,used:2});
  m.lots.push({left:200,end:t+1});
  a.deepEqual(read(), {lastVisit:new Date(t-1234),tier:"gold",ready:true,expiring:true});
  m.lots[0].end=t;
  m.packs[0].frozenAt=t;
  a.equal(read().ready,false);
  a.equal(read().expiring,false);
  delete m.packs[0].frozenAt;
  m.packs[0].used=4;
  a.equal(read().expiring,false);
  m.gifts.push({type:"socks",used:"",end:t+1});
  a.equal(read().ready,true);
  m.gifts[0].used="claimed";
  a.equal(read().ready,false);
});

test("Stamp three saves a discount until first package checkout or cycle expiry", () => {
  const member = () => {
    const s = setup();
    for (let i = 0; i < 3; i++) s.add("single", {price:300});
    return s;
  };
  const s = member();
  const [gift] = available(s.read(), t);
  a.equal(gift.stamp, 3);
  a.equal(gift.value, 10);
  a.throws(() => s.add("redeem", {gifts:[gift.key]}));
  a.equal(available(s.add("single", {price:300}, t+day), t+day)[0].key, gift.key);
  const paid = s.add("purchase", {index:0,gifts:[gift.key]}, t+2*day);
  a.equal(paid.packs[0].paid, 1620);
  a.equal(available(paid,t+2*day).length,0);
  const skipped = member().add("purchase", {index:0});
  a.equal(skipped.packs[0].paid, 1800);
  a.equal(available(skipped,t).length,0);
  a.equal(available(member().read(gift.end),gift.end).length,0);
});

test("A returning Standard member keeps package points and can collect socks only once", () => {
  const s = setup();
  s.add("single",{price:300});
  s.add("tier",{tier:"gold"});
  s.add("purchase",{index:3});
  s.add("tier",{tier:"standard"});
  for(let i=0;i<4;i++) s.add("single",{price:300});
  const m = s.read();
  a.equal(m.stamps,5);
  a.deepEqual(available(m,t).map(g=>g.stamp),[5]);
  const gifts = [available(m,t)[0].key];
  const result = s.add("redeem",{gifts});
  a.equal(result.stamps,5);
  a.equal(available(result,t).length,0);
  a.equal(balance(result,t),580);
  a.throws(()=>s.add("redeem",{gifts}));
  a.equal(balance(s.add("redeem",{shop:[2]}),t),80);
});

test("Manual gift confirmation accepts exactly four digits", () => {
  const previous = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "test-fixture";
  try {
    const {challenge,confirmCode}=moduleAt("confirmation");
    const revision = new Date(t);
    const code = challenge("a",revision);
    a.match(code,/^\d{4}$/);
    a.ok(confirmCode(code,"a",revision));
    a.equal(confirmCode(code+"1234","a",revision),false);
    a.equal(confirmCode(code.slice(1),"a",revision),false);
  } finally {
    if(previous===undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET=previous;
  }
});

test("OJA Standard awards independent stamps for the first paid single and first package",()=>{
  const s=setup(oja,true);
  s.add("join",{target:"b"});
  const ref=()=>s.read(t,"b");
  a.equal(ref().stamps,0);
  s.add("single",{price:300,discount:50});
  a.equal(ref().stamps,1);
  s.add("single",{price:300});
  a.equal(ref().stamps,1);
  s.add("purchase",{index:0});
  a.equal(ref().stamps,3);
  a.deepEqual(ref().referralStamps.map(x=>x.count),[1,2]);
  a.deepEqual(available(ref(),t).map(x=>x.stamp),[3]);
  a.equal(ref().visits.length,0);
  a.equal(ref().packs.length,0);
  a.equal(balance(ref(),t),0);
  s.add("attend",{target:"e3"});
  s.add("purchase",{index:2});
  a.equal(ref().stamps,3);
});

test("OJA Standard package first gives exactly two, reversal removes them and milestones",()=>{
  const s=setup(oja,true);
  s.add("single",{price:300},t,"b");
  s.add("join",{target:"b"});
  s.add("purchase",{index:3});
  const ref=s.read(t,"b");
  a.equal(ref.stamps,3);
  a.equal(ref.visits.length,1);
  a.equal(ref.referralStamps[0].count,2);
  a.equal(ref.gifts.length,1);
  s.add("reverse",{target:"e2",reason:"refund"});
  a.equal(s.read(t,"b").stamps,1);
  a.equal(s.read(t,"b").gifts.length,0);
});

test("Two referral stamps carry across a cycle and protect a claimed gift against reversal",()=>{
  const s=setup(oja,true);
  for(let i=0;i<9;i++)s.add("single",{price:300},t,"b");
  s.add("join",{target:"b"});
  s.add("purchase",{index:1});
  const ref=s.read(t,"b");
  a.equal(ref.stamps,1);
  const gift=available(ref,t).find(g=>g.stamp===10);
  s.add("redeem",{gifts:[gift.key]},t,"b");
  a.throws(()=>s.add("reverse",{target:"e10",reason:"refund"}));
});

test("OJA Gold still uses points and the minimum package threshold",()=>{
  for(const [index,extra] of [[0,0],[2,300]]){
    const s=setup(oja,true);
    s.add("tier",{tier:"gold"},t,"b");
    s.add("join",{target:"b"});
    s.add("single",{price:300,discount:5});
    a.equal(balance(s.read(t,"b"),t),0);
    s.add("single",{price:300});
    s.add("purchase",{index});
    const ref=s.read(t,"b");
    a.equal(ref.stamps,0);
    a.equal(balance(ref,t),100+extra);
  }
});

test("OJA disabled referral rules and expired cycles are respected",()=>{
  const s=setup({...oja,bonuses:oja.bonuses.filter(b=>b.kind!=="friendVisit")},true);
  s.add("single",{price:300},t,"b");
  s.add("join",{target:"b"});
  s.add("single",{price:300});
  a.equal(s.read(t,"b").stamps,1);
  s.add("purchase",{index:0},t+121*day);
  a.equal(s.read(t+121*day,"b").stamps,2);
});

test("10 → 8 immediately preserves stamps, completes a cycle, and carries surplus without extending expiry", () => {
  const { programmeProblem } = moduleAt("rules");
  const next = structuredClone(oja);
  next.target = 8;
  a.match(programmeProblem(next), /stamp 10/);
  next.milestones[3].enabled = false;
  next.cycleDays = 90;
  a.equal(programmeProblem(next), undefined);
  for (const count of [6,8,9,10]) {
    const s = setup();
    for (let i = 0; i < count; i++) s.add("single", {price: 500});
    const old = structuredClone(s.read().gifts);
    const modified = s.reviseRules(next,t+day).get("a");
    const expected = count === 10 ? "10 / 10" : count === 9 ? "1 / 8" : count+" / 8";
    a.equal(display(modified,next,t+day).value,expected);
    a.equal(modified.end,t+120*day);
    for (const gift of old) a.deepEqual(modified.gifts.find(g=>g.key===gift.key),gift);
    a.equal(new Set(modified.gifts.map(g=>g.key)).size,modified.gifts.length);
    if (count===8 || count===10) {
      const restarted=s.add("single",{price:500},t+2*day);
      a.equal(restarted.stamps,1);
      a.equal(restarted.target,8);
      a.equal(restarted.end,t+92*day);
    } else if (count===9) {
      a.match(modified.message,/1 cycle completed/);
      const socks=available(modified,t+day).find(g=>g.type==="socks");
      a.equal(s.add("redeem",{gifts:[socks.key]},t+day).stamps,1);
      a.equal(s.add("single",{price:500},t+2*day).stamps,2);
    }
  }
});

test("an increase and milestone changes immediately affect unfinished cycles including referral credits", () => {
  const s = setup(oja, true);
  for (let i=0;i<2;i++) s.add("single", {price:300});
  const next = structuredClone(oja);
  next.target=12;
  next.milestones[0].value=20;
  next.milestones[0].name="20% off first package";
  next.milestones.push({stamp:12,name:"New gift",type:"gift",value:0,enabled:true});
  a.equal(s.reviseRules(next).get("a").stamps,2);
  a.equal(s.read().target,12);
  s.add("join",{target:"a"},t,"b");
  s.add("single",{price:300},t,"b");
  a.equal(s.read().gifts[0].value,20);
  a.equal(s.read().target,12);
  const later=t+121*day;
  a.equal(s.add("single",{price:300},later).target,12);
  s.add("single",{price:300},later);
  a.equal(s.add("single",{price:300},later).gifts.at(-1).value,20);
});

test("unlocked rewards can be given on later visits and never redeemed twice", () => {
  const s=setup();
  for(let i=0;i<5;i++) s.add("single",{price:500});
  const socks=available(s.read(),t).find(g=>g.type==="socks");
  a.ok(socks);
  const next=structuredClone(oja);
  next.target=8;
  next.milestones[3].enabled=false;
  next.milestones[1].enabled=false;
  s.reviseRules(next,t+day);
  const later=t+10*day;
  s.add("single",{price:500},later);
  a.ok(available(s.read(later),later).some(g=>g.key===socks.key));
  const claimed=s.add("redeem",{gifts:[socks.key]},later);
  a.equal(claimed.gifts.find(g=>g.key===socks.key).used,s.rows.at(-1).key);
  a.equal(available(claimed,later).some(g=>g.key===socks.key),false);
  a.throws(()=>s.add("redeem",{gifts:[socks.key]},later),/already used or expired/);
  a.equal(available(s.read(t+120*day),t+120*day).length,0);
});

test("lower target can complete several cycles; settings replays do not grant duplicate milestones",()=>{
  const start={...oja,target:10,milestones:[]};
  const s=setup(start);
  for(let i=0;i<9;i++) s.add("single",{price:500});
  const next={...start,target:2,milestones:[{stamp:2,type:"gift",name:"Milestone",value:0,enabled:true}]};
  const m=s.reviseRules(next,t+day).get("a");
  a.deepEqual([m.stamps,m.target,m.gifts.length],[1,2,4]);
  a.equal(new Set(m.gifts.map(g=>g.key)).size,4);
  a.ok(m.gifts.every(g=>g.end===t+120*day));
  const again=s.reviseRules(next,t+2*day).get("a");
  a.equal(again.gifts.length,4);
  a.equal(again.stamps,1);
});

test("moving an earned milestone never rewrites the entitlement or awards it again in that cycle",()=>{
  const s=setup();
  for(let i=0;i<5;i++) s.add("single",{price:500});
  const old=s.read().gifts.find(g=>g.type==="socks");
  const next=structuredClone(oja);
  next.milestones[1].stamp=7;
  s.reviseRules(next,t+day);
  s.add("single",{price:500},t+2*day);
  const m=s.add("single",{price:500},t+2*day);
  a.deepEqual(m.gifts.filter(g=>g.type==="socks"),[old]);
});

test("catalogue additions and changes snapshot price, sessions, expiry and activation at purchase", () => {
  const s=setup();
  s.add("purchase",{index:0},t,"a");
  const next=structuredClone(oja);
  next.packages[0]={sessions:5,price:2200,days:45,enabled:true};
  next.packages[1].enabled=false;
  next.packages.push({sessions:10,price:4000,days:50,enabled:true});
  next.firstOnVisit=false;
  next.queueOnVisit=false;
  s.changeRules(next);
  a.throws(()=>s.add("purchase",{index:1},t,"c"),/Unavailable package/);
  const started=s.add("attend",{target:"e0"},t+day,"a");
  a.deepEqual([started.packs[0].sessions,started.packs[0].price,started.packs[0].days,started.packs[0].end],[4,1800,30,t+31*day]);
  const b=s.add("purchase",{index:0},t+day,"b").packs[0];
  a.deepEqual([b.sessions,b.price,b.days,b.start],[5,2200,45,t+day]);
  const c=s.add("purchase",{index:6},t+day,"c").packs[0];
  a.deepEqual([c.sessions,c.price,c.days],[10,4000,50]);
  const queued=s.add("purchase",{index:6},t+day,"a").packs[1];
  a.equal(queued.onVisit,false);
  a.equal(s.read(t+32*day).packs[1].start,t+31*day);
});

test("new rate, expiry, automatic bonus edits and points store costs don't rewrite old credits or redemptions", () => {
  const s=setup();
  s.add("purchase",{index:2});
  const old=s.read().lots.map(l=>({...l}));
  const next=structuredClone(oja);
  next.rate=20;
  next.months=3;
  next.bonuses.find(b=>b.kind==="first").enabled=false;
  next.bonuses.find(b=>b.kind==="monthly" && b.threshold===8).amount=200;
  next.bonuses.push({kind:"monthly",threshold:2,amount:75,enabled:true});
  next.shop[4].enabled=false;
  next.shop.push({name:"New gift",cost:150,type:"gift",value:0,enabled:true});
  s.changeRules(next);
  a.deepEqual(s.read().lots,old);
  s.add("purchase",{index:0},t,"b");
  a.equal(balance(s.read(t,"b"),t),360);
  a.equal(balance(s.read(t+100*day,"b"),t+100*day),0);
  s.add("attend",{target:"e0"},t+day);
  s.add("attend",{target:"e0"},t+day);
  a.equal(s.read(t+day).lots.at(-1).total,75);
  a.throws(()=>s.add("redeem",{shop:[4]},t+day),/Reward unavailable/);
  s.add("redeem",{shop:[9]},t+day);
  a.equal(s.read(t+day).gifts.at(-1).cost,150);
  const newer=structuredClone(next);
  newer.shop[9].cost=250;
  s.changeRules(newer);
  a.equal(s.read(t+day).gifts.at(-1).cost,150);
  const spent=s.add("redeem",{shop:[9]},t+day);
  a.equal(spent.gifts.at(-1).cost,250);
  a.equal(balance(spent,t+day),115);
});

test("programme validation rejects invalid targets, discounts, active duplicate milestones and packages", () => {
  const {programmeProblem}=moduleAt("rules");
  const next=structuredClone(oja);
  next.milestones.push({...next.milestones[0]});
  a.match(programmeProblem(next),/one active reward/);
  next.milestones.at(-1).enabled=false;
  a.equal(programmeProblem(next),undefined);
  next.packages.push({...next.packages[0]});
  a.match(programmeProblem(next),/identical/);
  next.packages.at(-1).enabled=false;
  next.shop[0].value=0;
  a.match(programmeProblem(next),/discount/);
  next.shop[0].value=100;
  next.target=31;
  a.ok(programmeProblem(next));
});

test("a lower cycle target unlocks a newly reachable final gift, available from reception later",()=>{
  const s=setup();
  for(let i=0;i<6;i++) s.add("single",{price:500});
  const next=structuredClone(oja);
  next.target=6;
  next.milestones[2].enabled=false;
  next.milestones[3].stamp=6;
  const m=s.reviseRules(next,t+day).get("a");
  a.equal(m.stamps,6);
  a.equal(m.target,6);
  const free=available(m,t+day).find(g=>g.type==="session");
  a.equal(free.stamp,6);
  a.equal(free.end,t+120*day);
  a.equal(s.add("redeem",{gifts:[free.key]},t+5*day).stamps,6);
  a.throws(()=>s.add("redeem",{gifts:[free.key]},t+6*day),/used or expired/);
});

test("reception distinguishes unavailable first-package reward and next eligible milestone",()=>{
  const {stampRewardProgress}=moduleAt("display");
  const s=setup();
  s.add("purchase",{index:0});
  for(let i=0;i<3;i++) s.add("single",{price:500});
  const m=s.read();
  a.equal(available(m,t).length,0);
  const p=stampRewardProgress(m,oja,t);
  a.equal(p.stamps,3);
  a.equal(p.blocked[0].stamp,3);
  a.deepEqual(p.upcoming.map(g=>g.stamp),[5,8,10]);
  for(let i=0;i<2;i++) s.add("single",{price:500});
  a.ok(available(s.read(),t).some(g=>g.type==="socks"));
  a.equal(stampRewardProgress(s.read(),oja,t).upcoming[0].stamp,8);
  const expired=stampRewardProgress(s.read(t+121*day),oja,t+121*day);
  a.equal(expired.stamps,0);
  a.equal(expired.upcoming[0].stamp,5);
});

test("Revenue periods use local Cairo calendar and exclude reversed sales", () => {
  const { revenuePeriods, salesSummary } = moduleAt("reporting");
  const now = Date.parse("2026-12-18T12:00:00Z"), zone = "Africa/Cairo";
  a.deepEqual(revenuePeriods(now, zone), { today: "2026-12-18", week: "2026-12-14", month: "2026-12-01" });
  a.equal(revenuePeriods(Date.parse("2026-12-13T22:01:00Z"), zone).week, "2026-12-14");
  const rows = [
    { kind: "single", paid: 90, discount: 10, at: Date.parse("2026-12-13T22:01:00Z"), branch: "A" },
    { kind: "purchase", paid: 400, discount: 50, at: now, branch: "A" },
    { kind: "single", paid: 60, discount: 0, at: Date.parse("2026-12-01T12:00:00Z"), branch: "B" },
    { kind: "Reversed purchase", paid: 700, discount: 0, at: now, branch: "A" },
    { kind: "attend", paid: 0, discount: 0, at: now, branch: "A" },
  ];
  a.deepEqual(salesSummary(rows, zone, "2026-12-14", "2026-12-18"), {
    singles: 1, packages: 1, singleSales: 90, packageSales: 400, discounts: 60, total: 490,
  });
  a.equal(salesSummary(rows, zone, "2026-12-01", "2026-12-18").total, 550);
  a.equal(salesSummary(rows, zone, "", "", "B").total, 60);
  a.equal(salesSummary([], zone).total, 0);
});
test("Customer CSV includes only selected records and neutralizes spreadsheet formulas", () => {
  const { customerCsv, packageFilter } = moduleAt("reporting");
  const { empty } = moduleAt("engine");
  const customer = { id: "id", memberNumber: "BL-1", name: '=HYPERLINK("bad")', phone: "010123", instagram: "@someone", createdAt: "2026-12-01T12:00:00Z", m: empty() };
  const csv = customerCsv([customer], t, "Africa/Cairo", { standard: "Standard", gold: "Gold" });
  a.ok(csv.includes(`"'=HYPERLINK(""bad"")"`));
  a.ok(csv.includes(`"'010123"`));
  a.ok(csv.includes("No current package"));
  a.equal(csv.split("\r\n").length, 2);
  a.equal(packageFilter(customer.m, t, "current"), false);
  a.equal(packageFilter(customer.m, t, "none"), true);
});

test("OJA staff redeem points without a code, retaining stamp and other business verification", () => {
  const {requiresRewardCode} = moduleAt("reward-scan");
  a.equal(requiresRewardCode(true, {shop:[0]}), false);
  a.equal(requiresRewardCode(false, {shop:[0]}), true);
  a.equal(requiresRewardCode(true, {shop:[0],gifts:["stamp"]}), true);
  a.equal(requiresRewardCode(true, {gifts:["stamp"]}), true);
  a.equal(requiresRewardCode(false, {}), false);
});

test("Rony links and short codes are shareable, mobile referral lookup is staff only", () => {
  const {salonReferralTarget} = moduleAt("referral");
  const url = "https://getbeloyal.app/join/rony-el-soury?ref=abCD1234";
  for (const input of [url, "BL-ABCD1234", "abcd١٢٣٤"]) {
    a.equal(salonReferralTarget(input), "BL-ABCD1234");
  }
  a.equal(salonReferralTarget(url.replace("rony-el-soury","other")), "");
  a.equal(salonReferralTarget("+20 100 123 4567"), "");
  a.equal(salonReferralTarget("+٢٠ ١٠٠ ١٢٣ ٤٥٦٧", true), "01001234567");
});
