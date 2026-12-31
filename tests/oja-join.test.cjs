const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const ts = require("typescript");
const React = require("react");

function loadComponent(file, mocks = {}, navigator = {}) {
  const exports = {};
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function("exports", "require", "navigator", compiled)(exports, id => {
    if (id.endsWith(".css")) return {};
    if (id === "@/lib/hybrid/reception-access") return loadComponent("lib/hybrid/reception-access.ts");
    if (id === "@/lib/business/jordan") return require("./load-business.cjs")("jordan");
    return Object.hasOwn(mocks, id) ? mocks[id] : require(id);
  }, navigator);
  return exports;
}

function matchesReception(where, id, branch, cafeId) {
  assert.deepEqual(where, {
    id, role:"CASHIER", isEnabled:true, cashierLocationId:branch,
    cashierLocation:{cafeId:"oja", archivedAt:null},
    OR:[{staffCafeId:"oja"},{staffCafeId:null,cashierCafeId:"oja"}],
  });
  return where.OR[1].cashierCafeId === cafeId;
}

function walk(element) {
  if (Array.isArray(element)) return element.flatMap(walk);
  if (!React.isValidElement(element)) return [];
  return [element, ...walk(element.props.children)];
}

const standard = { title: "OJA Standard Club", paper: "#FFFFEB", ink: "#486A59", accent: "#95ADA0", logo: "/brands/oja/logo.jpg" };
const gold = { title: "OJA Gold Club", paper: "#EBD5A5", ink: "#213F35", accent: "#826636", logo: standard.logo };

test("OJA tier descriptions are static list items in both languages", () => {
  const { Welcome } = loadComponent("components/hybrid/Welcome.tsx");
  for (const arabic of [false, true]) {
    const tree = walk(Welcome({ name: "OJA", standard, gold, arabic }));
    assert.equal(tree.filter(el => el.type === "li").length, 2);
    assert.equal(tree.find(el => el.type === "h1").props.children, arabic ? "اكتشفي نوادي أوجا" : "Discover the OJA Clubs");
    assert.equal(tree.filter(el => el.type === "img" || el.props.src || el.props["aria-hidden"] === "true").length, 0);
    assert.equal(tree.filter(el => el.type === "button" || el.type === "a" || el.props.role === "button" || el.props.onClick).length, 0);
    assert.deepEqual(tree.filter(el => el.type === "bdi").map(el => el.props.children), ["Standard Club", "Gold Club"]);
  }
});

test("the referral clipboard contains only the displayed eight-character code", async () => {
  const clipboard = [];
  const labels = [];
  const stub = () => null;
  const { ClubCard } = loadComponent("components/hybrid/Card.tsx", {
    react: { ...React, useState: initial => [initial, label => labels.push(label)] },
    "@/lib/business/oja": {},
    "./StampGift": { StampGifts: stub },
    "./MemberRewards": { MemberRewards: stub },
    "@/lib/hybrid/ribbon": {},
    "@/lib/hybrid/bonus": {},
    "@/lib/hybrid/engine": { available: () => [], balance: () => 0 },
    "@/lib/hybrid/display": { display: () => ({ ...standard, gold: false, target: 0, rewards: [] }) },
  }, { clipboard: { writeText: async value => clipboard.push(value) } });
  const code = "ABCD1234";
  const tree = walk(ClubCard({
    m: { stamps: 0, history: [], gifts: [], packs: [], lots: [] },
    r: { standard, gold, bonuses: [], shop: [] },
    name: "Member", token: "member-token", referralCode: code, now: 0,
  }));
  assert.ok(tree.some(el => el.type === "b" && el.props.children === code));
  assert.ok(tree.some(el => el.props.value === "BL:member-token" && el.props.level === "M" && el.props.size === 184));
  const copy = tree.find(el => el.type === "button" && el.props.children === "Copy referral code");
  assert.ok(copy);
  await copy.props.onClick();
  assert.deepEqual(clipboard, [code]);
  assert.deepEqual(labels, ["Referral code copied"]);
});

test("staff enrollment requires a valid OJA phone, assigned branch and atomic journal enrollment", async () => {
  const { NextRequest } = require("next/server");
  const { z } = require("zod");
  class Conflict extends Error {}
  let user = { id: "owner", name: "Owner", role: "CAFE_ADMIN" };
  let rejectEnrollment = false;
  const members = [];
  const enrollments = [];
  const prisma = {
    cafeLocation: { findMany: async ({ where }) => {
      assert.deepEqual(where, { cafeId: "oja", archivedAt: null });
      return [{ id: "main" }, { id: "other" }];
    } },
    customer: { findFirst: async () => null },
    $transaction: async callback => {
      const pending = [];
      const tx = {
        user:{findFirst:async ({where})=>matchesReception(where,user.id,"other",user.cashierCafeId)?{id:user.id}:null},
        customer: { create: async ({data}) => {
        const row = { ...data, id: "new-member" };
        pending.push(row);
        return row;
      } } };
      const value = await callback(tx);
      members.push(...pending);
      return value;
    },
  };
  const { POST } = loadComponent("app/api/customers/route.ts", {
    "@/lib/prisma": { prisma },
    "@/lib/require-active-cafe": { requireActiveCafe: async () => ({ allowed: true, authData: {
      user, cafeId: "oja", cafe: { slug: "oja", loyaltyMode: "HYBRID", businessType: "OTHER" },
    } }) },
    "@/lib/pharmacy/wallet-enrollment": { pharmacyWalletEnrollmentEnabled: () => false, walletPairingCodePattern: /never/ },
    "@/lib/pharmacy/config": { pharmacyProcessingEnabled: () => false },
    "@/lib/pharmacy/record-consent": { staffConsentInput: z.object({}) },
    "@/lib/pharmacy/medications": { PharmacyError: class extends Error {} },
    "@/lib/hybrid/engine": { Conflict },
    "@/lib/hybrid/store": { enabled: () => true, enroll: async (tx, cafeId, id, branch, code, actor) => {
      assert.ok(tx.customer.create);
      if (rejectEnrollment) throw new Conflict("Referral unavailable");
      enrollments.push({ cafeId, id, branch, code, actor });
    } },
  });
  const post = (data = {}, origin = "https://example.com") => POST(new NextRequest("https://example.com/api/customers", {
    method: "POST", headers: {origin, "Content-Type": "application/json"}, body: JSON.stringify({
      name: "Test Member", birthday: "2000-01-01", phone: "01012345678", privacyAccepted: true,
      marketingConsent: true, hybridLocationId: "main", ...data,
    }),
  }));
  assert.equal((await post({}, "https://untrusted.example")).status, 403);
  assert.equal((await post({phone: "", instagram: "member"})).status, 400);
  assert.equal((await post({hybridLocationId: "foreign"})).status, 400);
  assert.equal((await post({hybridLocationId: undefined})).status, 400);
  assert.equal((await post({marketingConsent: false})).status, 400);
  assert.equal(members.length, 0);
  rejectEnrollment = true;
  assert.equal((await post({referral: "BL-ABCD1234"})).status, 409);
  assert.equal(members.length, 0);
  rejectEnrollment = false;
  const response = await post({referral: "BL-ABCD1234"});
  assert.equal(response.status, 201);
  assert.equal((await response.json()).publicToken.length, 48);
  assert.equal(members[0].instagram, null);
  assert.equal(members[0].joinLocationId, "main");
  assert.deepEqual(enrollments[0], {cafeId: "oja", id: "new-member", branch: "main", code: "BL-ABCD1234", actor: "Owner · owner"});
  user = { id: "cashier", name: "Reception", role: "CASHIER", cashierLocationId: "other", cashierCafeId: "oja" };
  assert.equal((await post()).status, 400);
  assert.equal((await post({hybridLocationId: "other"})).status, 201);
  assert.equal(enrollments[1].branch, "other");
  user.cashierCafeId = "foreign";
  assert.equal((await post({hybridLocationId: "other"})).status, 403);
});

test("dashboard mutation returns a committed projection, with cashier data scoped to the scanned member", async () => {
  const { NextRequest } = require("next/server");
  const { z } = require("zod");
  const owner = { id: "owner", name: "Owner", role: "CAFE_ADMIN" };
  const cashier = { id: "cashier", name: "Reception", role: "CASHIER", cashierLocationId: "main" };
  let user = owner;
  let committed = false;
  const updates = [];
  const member = { stamps: 3, packs: [{paid:700,price:800,used:1}], history: [{ paid:700, discount:100, reason: "owner-only", key: "event" }] };
  const states = new Map([["member", member], ["other", { stamps: 6, history: [] }]]);
  class Conflict extends Error {}
  const prisma = {
    cafe: { findUnique: async () => ({ slug: "oja", loyaltyMode: "HYBRID", hybrid: { version: 9, rules: {} }, locations: [{ id: "main" }] }) },
    customer: { findFirst: async ({ where }) => {
      assert.equal(where.cafeId, "oja");
      assert.equal(where.publicToken, "token");
      return { updatedAt: new Date() };
    } },
    $transaction: async run => {
      committed = false;
      const result = await run({});
      committed = true;
      return result;
    },
  };
  const { POST } = loadComponent("app/api/hybrid/route.ts", {
    "@/lib/hybrid/reward-scan": { rewardScan: () => null },
    "@/lib/hybrid/reward-qr": {},
    "@/lib/prisma": { prisma },
    "@/lib/require-active-cafe": { requireActiveCafe: async () => ({ allowed: true, authData: { user, cafeId: "oja" } }) },
    "@/lib/require-super-admin": {},
    "@/lib/public-api-security": { applyPublicRateLimit: async () => null },
    "@/lib/wallet/updates": { scheduleWalletUpdate: id => { assert.ok(committed); updates.push(id); } },
    "@/lib/hybrid/engine": { Conflict, check: (ok, message) => { if (!ok) throw new Conflict(message); } },
    "@/lib/hybrid/rules": { rulesSchema: z.object({}), validDiscounts: () => true, command: z.object({kind:z.literal("single"),gifts:z.array(z.string()).default([]),shop:z.array(z.number()).default([])}) },
    "@/lib/hybrid/store": { enabled: () => true, record: async () => ({
      ids: ["member"], projection: {version: 10, at: 123, states, event: {key:"event", r:{rate:5}} },
    }) },
  });
  const post = () => POST(new NextRequest("https://example.com/api/hybrid", {
    method: "POST", headers: {origin:"https://example.com", "Content-Type":"application/json", "x-member":"token"},
    body: JSON.stringify({action:"post", id:"member", branch:"main", version:9, key:"d9428888-122b-4dc1-82f0-e0e21cbcc011", op:{kind:"single"}, confirmed:true}),
  }));
  const adminRes = await post();
  assert.equal(adminRes.status, 200);
  const adminPatch = (await adminRes.json()).patch;
  assert.equal(adminPatch.version, 10);
  assert.equal(adminPatch.states.length, 2);
  assert.equal(adminPatch.audit.rate, 5);
  user = cashier;
  const cashierRes = await post();
  assert.equal(cashierRes.status, 200);
  const patch = (await cashierRes.json()).patch;
  assert.deepEqual(patch.states, [{id:"member", m:{stamps:3,packs:[{used:1}],history:[{key:"event"}]}}]);
  assert.equal(patch.audit, undefined);
  assert.deepEqual(updates, ["member", "member"]);
});

test("Hybrid settings save validates conflicts, scope, versions, and schedules only relevant wallet refreshes", async () => {
  const { NextRequest } = require("next/server");
  const ruleModule = loadComponent("lib/hybrid/rules.ts");
  const { oja } = ruleModule;
  let rules = structuredClone(oja), version = 7;
  let role = "CAFE_ADMIN";
  const saves = [], refresh = [], revisions = [], caches = [];
  const engine = loadComponent("lib/hybrid/engine.ts");
  const events = [];
  for (const [who,count] of [["six",6],["nine",9],["complete",10]]) {
    for (let i=0;i<count;i++) events.push({key:"event"+events.length,who,at:Date.now()-10000,actor:"staff",branch:"main",zone:"Africa/Cairo",r:oja,op:ruleModule.command.parse({kind:"single",price:500,repeat:true})});
  }
  let locked = false, committed = false;
  const prisma = {
    $transaction: async run => {locked=false;committed=false; const response=await run(prisma); committed=true; return response;},
    $queryRaw: async () => {locked=true;},
    hybridConfig: {findUniqueOrThrow:async()=>{assert.ok(locked);return {version};}},
    hybridEvent: {createMany:async({data})=>{assert.ok(locked); revisions.push(...data); events.push(...data.map(e=>({...e.payload,key:e.key,who:e.customerId,at:+e.at,actor:e.actor,branch:e.branch})));}},
    customer: {updateMany: async ({where,data})=>{assert.ok(locked);assert.equal(where.cafeId,"tenant");caches.push({ids:where.id.in,stamps:data.stamps});}},
    cafe: {
      findUnique: async () => ({ slug: "oja", timezone:"Africa/Cairo", loyaltyMode: "HYBRID", hybrid: { version, rules }, locations: [{ id: "main" }] }),
      update: async ({where, data}) => {
        assert.ok(locked);
        assert.deepEqual(where, {id:"tenant"});
        assert.equal(data.hybrid.update.where.version, version);
        const change=data.hybrid.update.data;
        assert.equal(change.changes.create.actor,"staff");
        assert.equal(change.changes.create.version,version);
        rules=change.rules;
        version++;
        saves.push(data);
      }
    }
  };
  const { POST } = loadComponent("app/api/hybrid/route.ts", {
    "@/lib/hybrid/reward-scan": { rewardScan: () => null },
    "@/lib/hybrid/reward-qr": {},
    "@/lib/prisma": { prisma },
    "@/lib/require-active-cafe": { requireActiveCafe: async () => ({allowed:true,authData:{user:{id:"staff",name:"Owner",role,cashierLocationId:"main"},cafeId:"tenant"}}) },
    "@/lib/require-super-admin": {},
    "@/lib/public-api-security": { applyPublicRateLimit: async () => null },
    "@/lib/wallet/updates": { scheduleBusinessWalletUpdate: id => {assert.ok(saves.length && committed); refresh.push(id);} },
    "@/lib/hybrid/engine": engine,
    "@/lib/hybrid/rules": ruleModule,
    "@/lib/hybrid/store": { enabled: () => true, stream: async () => {assert.ok(locked);return events;} },
  });
  const post = (r, v=version) => POST(new NextRequest("https://example.com/api/hybrid", {
    method:"POST",headers:{origin:"https://example.com","Content-Type":"application/json"},
    body:JSON.stringify({action:"save",rules:r,version:v}),
  }));
  const next=structuredClone(oja);
  next.target=8;
  assert.equal((await post(next)).status,400);
  assert.equal(saves.length,0);
  next.milestones[3].enabled=false;
  assert.equal((await post(next)).status,200);
  assert.equal(saves[0].rewardTarget,8);
  assert.equal(saves[0].rewardName,next.milestones[2].name);
  assert.deepEqual(revisions.map(e=>e.customerId),["six","nine"]);
  assert.ok(revisions.every(e=>e.cafeId==="tenant" && e.payload.stampRevision===true && e.kind==="notice"));
  assert.deepEqual(caches,[{ids:["six"],stamps:6},{ids:["nine"],stamps:1}]);
  const states=engine.replay(events,Date.now());
  assert.equal(states.get("six").target,8);
  assert.equal(states.get("nine").stamps,1);
  assert.equal(states.get("complete").target,10);
  assert.deepEqual(refresh,["tenant"]);
  assert.equal((await post(next,7)).status,409);
  role="CASHIER";
  assert.equal((await post(next)).status,409);
  role="CAFE_ADMIN";
  const rate={...rules,rate:20};
  assert.equal((await post(rate)).status,200);
  assert.equal(rules.rate,20);
  assert.equal(refresh.length,1);
  assert.equal(revisions.length,2);
  const altered=structuredClone(rules);
  altered.standard.title="Unauthorized card";
  assert.equal((await post(altered)).status,409);
  assert.equal(saves.length,2);
});

test("Hybrid add-member trigger is distinct from legacy business styling and retains its accessible label", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  let hybrid = true, arabic = false;
  const stub = () => null;
  const { default: NewCustomerDialog } = loadComponent("components/customers/NewCustomerDialog.tsx", {
    "@/lib/pharmacy/consent": {PHARMACY_CONSENT_VERSION:"test"},
    "@/components/pharmacy/StaffConsentFields": {__esModule:true,default:stub,noStaffConsent:{}},
    "@/components/hybrid/ReferralField": {ReferralField:stub},
    "@/lib/hybrid/referral": {},
    "@/lib/business/phone-digits": {pasteEgyptianMobile:()=>stub},
    "@/components/language/LanguageToggle": {useBeLoyalLanguage:()=>({t:s=>s,arabic})},
    "@/components/theme/CafeThemeProvider": {useCafeTheme:()=>({theme:{accent:"#000000",buttonText:"#ffffff"},cafe:{slug:hybrid?"oja":"cafe",loyaltyMode:hybrid?"HYBRID":"STAMPS",businessType:hybrid?"PILATES":"CAFE"},userRole:"CAFE_ADMIN"})},
    "@/components/ui/dialog": {Dialog:stub,DialogContent:stub,DialogHeader:stub,DialogTitle:stub},
    "@/components/ui/action-button": {ActionButton:stub},
    "@/components/ui/input": {Input:stub},
  });
  const render=()=>renderToStaticMarkup(React.createElement(NewCustomerDialog));
  assert.match(render(),/class="hy-add-member"/);
  assert.match(render(),/>Add member</);
  arabic=true;
  assert.match(render(),/>إضافة عضو</);
  arabic=false;hybrid=false;
  assert.match(render(),/>New Member</);
  assert.doesNotMatch(render(),/hy-add-member/);
});

test("OJA reception can manage members without a scan but cannot access financial history or settings", async () => {
  const { NextRequest } = require("next/server");
  const { z } = require("zod");
  let role = "CASHIER", location = "main", tenant = "oja", reads = 0;
  const deleted = [];
  const tx = {
    $queryRaw: async () => [],
    user: { findFirst: async ({where}) => where.isEnabled && where.role === role &&
      (role === "CASHIER" ? matchesReception(where,"staff","main","oja") : where.cafeId === "oja") ? {id:"staff"} : null },
    hybridConfig: {updateMany: async ({where}) => ({count: Number(where.cafeId === "oja" && where.version === 1)})},
    customer: {
      findFirst: async ({where}) => where.cafeId === "oja" && where.memberNumber === "BL-1" && where.id === "member" ? {id:"member"} : null,
      delete: async ({where}) => deleted.push(where.cafeId_id),
    },
    hybridActive: {deleteMany: async ({where}) => assert.deepEqual(where,{customerId:"member",cafeId:"oja"})},
    hybridEvent: {updateMany: async ({where,data}) => {
      assert.deepEqual(where,{customerId:"member",cafeId:"oja"});
      assert.equal(data.customerId,null); assert.equal(data.archivedCustomerId,"member"); assert.equal(data.deletedBy,"staff");
    }},
  };
  const { GET, POST } = loadComponent("app/api/hybrid/route.ts", {
    "@/lib/hybrid/reward-scan": { rewardScan: () => null },
    "@/lib/hybrid/reward-qr": {},
    "@/lib/prisma": { prisma: {
      $transaction: async run => run(tx),
      cafe: { findUnique: async () => ({ slug: tenant, loyaltyMode: "HYBRID", hybrid: { version: 1, rules: { standard: { title: "Standard" }, gold: { title: "Gold" } } }, locations: [{ id: "main" }] }) },
      customer: {
        findMany: async ({ where, select }) => {
          reads++;
          assert.equal(where.cafeId, tenant);
          assert.equal(select.publicToken, undefined);
          if (where.publicToken) {
            assert.equal(select.phone, true);
            assert.equal(select.instagram, true);
            return [{id:"member", name:"Sample"}];
          }
          assert.equal(select.phone, true); assert.equal(select.instagram, true);
          return [{ id: "member", name: "Sample", memberNumber: "BL-1" }];
        }
      }
    } },
    "@/lib/require-active-cafe": { requireActiveCafe: async () => ({ allowed: true, authData: { user: { id: "staff", role, cashierLocationId: location }, cafeId: tenant } }) },
    "@/lib/require-super-admin": {},
    "@/lib/public-api-security": { applyPublicRateLimit: async () => null },
    "@/lib/wallet/updates": {scheduleWalletUpdate: () => {}},
    "@/lib/hybrid/engine": {
      Conflict: Error, check: (ok, message) => { if (!ok) throw new Error(message); },
      empty: () => ({ tier: "standard", stamps: 0, lots: [], visits: [], packs: [], history:[{paid:890, discount:50, reason:"private",kind:"single"}] }),
      replay: () => new Map(),
    },
    "@/lib/hybrid/rules": { rulesSchema: { parse: r => r }, command: z.object({kind:z.enum(["single","adjust","extend","reverse"]),shop:z.array(z.string()).default([]),gifts:z.array(z.string()).default([])}) },
    "@/lib/hybrid/store": { enabled: () => true, record: async (_, cafe, who, actor, branch, key, op, version, code, owner, staff) => {
      assert.deepEqual([cafe,who,branch,owner,staff], ["oja","member","main",undefined,"staff"]);
      return { ids: [] };
    }, stream: async (_, id) => { assert.equal(id, tenant); return []; } },
  });
  const url = "https://example.com/api/hybrid?view=directory";
  const get = () => GET(new NextRequest(url));
  let response = await get();
  assert.equal(response.status, 200);
  const directory = await response.json();
  assert.equal(directory.admin, false);
  assert.equal(directory.members[0].id, "member");
  assert.equal(directory.manageMembers, true);
  assert.equal(directory.members[0].m.tier, "standard");
  assert.deepEqual(directory.audit, []);
  assert.deepEqual(directory.members[0].m.history, [{kind:"single"}]);
  assert.equal(directory.members[0].publicToken, undefined);
  assert.doesNotMatch(JSON.stringify(directory), /paid|discount|private|publicToken/);
  location = "other"; assert.equal((await get()).status, 403);
  location = "main"; role = "CAFE_ADMIN"; assert.equal((await get()).status, 403);
  role = "CASHIER"; tenant = "other"; assert.equal((await get()).status, 403);
  tenant = "oja";
  assert.equal((await POST(new NextRequest(url, {
    method: "POST", headers: { origin: "https://example.com", "Content-Type": "application/json" },
    body: JSON.stringify({ action:"post", id:"member", branch:"main", version:1, key:"00000000-0000-4000-8000-000000000000", op:{kind:"single"}, confirmed:true })
  }))).status, 200);
  for (const kind of ["adjust","extend","reverse"]) {
    const action = branch => POST(new NextRequest(url, {
      method:"POST", headers:{origin:"https://example.com","Content-Type":"application/json"},
      body:JSON.stringify({action:"post", id:"member", branch, version:1, key:"00000000-0000-4000-8000-000000000000",op:{kind},confirmed:true})
    }));
    assert.equal((await action("main")).status, 200);
    assert.equal((await action("other")).status, 409);
  }
  assert.equal((await POST(new NextRequest(url, {
    method: "POST", headers: { origin: "https://example.com", "Content-Type":"application/json" },
    body: JSON.stringify({action:"save",rules:{},version:1})
  }))).status, 409);
  const remove = (overrides = {}, path = url) => POST(new NextRequest(path, {
    method:"POST", headers:{origin:"https://example.com","Content-Type":"application/json"},
    body:JSON.stringify({action:"deleteMember",id:"member",memberNumber:"BL-1",version:1,confirmed:true,...overrides})
  }));
  assert.equal((await remove({confirmed:false})).status,400);
  assert.equal((await remove({memberNumber:"BL-2"})).status,409);
  assert.equal((await remove({version:0})).status,409);
  assert.equal((await remove({id:"other"})).status,409);
  tenant="other"; assert.equal((await remove()).status,403); tenant="oja";
  assert.equal(deleted.length,0);
  assert.equal((await remove()).status,200);
  role="CAFE_ADMIN";
  assert.equal((await remove({}, "https://example.com/api/hybrid")).status,200);
  assert.deepEqual(deleted,Array(2).fill({cafeId:"oja",id:"member"}));
  role="CASHIER";
  assert.equal(reads, 1);
  const scanned = async () => (await (await GET(new NextRequest("https://example.com/api/hybrid", {headers:{"x-member":"sample"}}))).json());
  const staff = await scanned();
  assert.deepEqual(staff.audit, []);
  assert.deepEqual(staff.members[0].m.history, [{kind:"single"}]);
  role = "CAFE_ADMIN";
  assert.equal((await scanned()).members[0].m.history[0].paid, 890);
});

test("OJA reward list shows available and locked points rewards without a claim QR", () => {
  const {MemberRewards} = loadComponent("components/hybrid/MemberRewards.tsx", {
    react:{...React,useEffect:()=>{},useRef:()=>({current:null}),useState:v=>[v,()=>{}]},
    "@/lib/hybrid/reward-scan":loadComponent("lib/hybrid/reward-scan.ts"),
  });
  const html = require("react-dom/server").renderToStaticMarkup(MemberRewards({
    staffRedemption:true,token:"test",points:250,hasPackage:false,
    shop:[{enabled:true,name:"Mat",cost:200,type:"gift"},{enabled:true,name:"Session",cost:400,type:"session"}]
  }));
  assert.match(html,/Mat/);
  assert.match(html,/Session/);
  assert.match(html,/150 more points/);
  assert.match(html,/1 available/);
  assert.doesNotMatch(html,/show.*QR|redemption code|Preparing QR|perk-claim/i);
});
