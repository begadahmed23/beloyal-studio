/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const ts = require("typescript");
const { Decimal } = require("@prisma/client").Prisma;

// Exercise the real ledger and role checks with an isolated transaction adapter.
function load(name, tx) {
  const exports = {};
  const source = ts.transpileModule(readFileSync("lib/business/" + name + ".ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("exports", "require", source)(exports, id => {
    if (id === "@/lib/prisma") return { prisma: { $transaction: run => run(tx) } };
    return id.startsWith("./") ? load(id.slice(2), tx) : require(id);
  });
  return exports;
}

const actor = { id: "cashier", role: "CASHIER" };
const base = { locationId: "A", customerId: "member" };
const purchase = { ...base, kind: "PURCHASE", amount: "1500" };
const redeem = { ...base, kind: "REDEMPTION", rewardId: "meal", claimCode: "a".repeat(48) };
function fixture(slug = "shop") {
  const entries = [];
  const member = { pointsBalance: new Decimal(0) };
  const claim = { code: redeem.claimCode, cost: new Decimal(100), expiresAt: new Date(Date.now()+300000), consumedAt: null };
  const tx = {
    $queryRaw: () => [{ storeLimit: 2 }],
    cafe: { findUniqueOrThrow: () => ({ slug, isActive: true, loyaltyMode: "POINTS", pointsPerHundred: new Decimal(10) }) },
    user: { findFirst: ({where}) => {
      assert.equal(where.role, "CASHIER");
      assert.equal(where.isEnabled, true);
      return { name: "Test cashier", cashierLocationId: "A" };
    } },
    cafeLocation: { findFirst: ({where}) => ({ id: where.id }) },
    customer: { findUnique: () => member, update: ({data}) => Object.assign(member, data) },
    pointsTransaction: {
      findUnique: ({where}) => entries.find(row => Object.entries(Object.values(where)[0]).every(([k,v]) => row[k] === v)),
      aggregate: ({where}) => {
        const rows = entries.filter(row => row.purchaseId === where.purchaseId && row.kind === "REFUND");
        const sum = key => rows.reduce((total,row) => total.plus(row[key]), new Decimal(0));
        return { _sum:{ amount:sum("amount"), delta:sum("delta") } };
      },
      findFirst: ({where}) => where.id ? entries.find(row => row.id === where.id && row.kind === where.kind &&
        row.customerId === where.customerId && row.cafeId === where.cafeId) : entries.findLast(row =>
        row.cafeId === where.cafeId && row.customerId === where.customerId &&
        row.locationId === where.locationId && row.kind === where.kind &&
        (where.OR ?? [where]).some(match=>row.createdAt>match.createdAt.gt && (match.OR
          ? match.OR.some(filter=>Object.entries(filter).every(([key,value])=>row[key]===value))
          : Number(row.amount)===Number(match.amount)))),
      create: ({data}) => {
        const row = { ...data, id: randomUUID(), createdAt: new Date() };
        entries.push(row);
        return row;
      },
    },
    pointsReward: { findFirst: () => ({ name: "Meal", cost: new Decimal(100) }) },
    pointsRewardClaim: {
      findUnique: () => claim,
      updateMany: ({where,data}) => {
        if (claim.consumedAt || where.code !== claim.code || claim.expiresAt <= where.expiresAt.gt) return {count:0};
        Object.assign(claim,data);
        return {count:1};
      },
    },
  };
  const ledger = load("points-ledger", tx);
  const run = async input => ledger.recordPointsEntry("shop", actor, ledger.pointsEntrySchema.parse({requestId:randomUUID(), ...input}));
  return { run, entries, claim, tx };
}

test("receipt-free purchases warn before a second credit and retry safely", async () => {
  const {run, entries} = fixture();
  const order = {...purchase, requestId:randomUUID()};
  assert.equal((await run(order)).balance.toString(), "150");
  assert.equal((await run(order)).replay, true);
  await assert.rejects(run({...purchase, amount:"1500.00"}), {purchaseId:entries[0].id, points:"150", status:409});
  assert.equal(entries.length, 1);
  const second = {...purchase, requestId:randomUUID(), confirmPurchaseId:entries[0].id};
  assert.equal((await run(second)).balance.toString(), "300");
  assert.equal((await run(second)).replay, true);
  await assert.rejects(run({...purchase, confirmPurchaseId:entries[0].id}), {purchaseId:entries[1].id});
  assert.equal(entries.length, 2);
});

test("warning only matches same amount, member and branch within two minutes", async () => {
  const {run, entries} = fixture();
  await run(purchase);
  await run({...purchase, amount:"1501"});
  await run({...purchase, customerId:"other"});
  entries[0].locationId = "B";
  await run(purchase);
  entries.at(-1).createdAt = new Date(Date.now() - 120000);
  await run(purchase);
  assert.equal(entries.length, 5);
});

test("cashier cannot change branch or refund a nonexistent purchase", async () => {
  const {run} = fixture();
  await assert.rejects(run({...purchase, locationId:"B"}), /cannot process/);
  await assert.rejects(run({...base, kind:"REFUND", purchaseId:"p", amount:"100", reason:"return"}), /Purchase not found/);
});

test("cashier needs a valid timed reward and can consume it only once", async () => {
  const {run, entries, claim} = fixture();
  await run(purchase);
  await assert.rejects(run({...redeem, claimCode:undefined}), {name:"ZodError"});
  await assert.rejects(run({...redeem, claimCode:"b".repeat(48)}), /expired/);
  claim.expiresAt = new Date(0);
  await assert.rejects(run(redeem), /expired/);
  claim.expiresAt = new Date(Date.now()+300000);
  assert.equal((await run(redeem)).balance.toString(), "50");
  await assert.rejects(run(redeem), /already been redeemed/);
  assert.equal(entries.length, 2);
});

test("cashier refunds without reason, retries once, then refunds the remainder", async () => {
  const {run, entries} = fixture();
  await run(purchase);
  const refund = {...base, kind:"REFUND", amount:"500", purchaseId:entries[0].id};
  const first = {...refund, requestId:randomUUID()};
  assert.equal((await run(first)).balance.toString(),"100");
  assert.ok((await run(first)).replay);
  // The SQL refund constraint requires a non-null reason even when the form is blank.
  assert.equal(entries[1].reason,"No reason provided");
  await assert.rejects(run({...refund, amount:"1000.01"}), /exceeds/);
  assert.equal((await run({...refund, amount:"1000",reason:"  returned  "})).balance.toString(),"0");
  assert.equal(entries[2].reason,"returned");
  assert.equal(entries[2].actorId,actor.id);
  await assert.rejects(run(refund),/exceeds/);
});

test("cashier refunds enforce the original branch, customer, time and available points",async () => {
  const {run,entries}=fixture();
  await run(purchase);
  const refund={...base, kind:"REFUND", amount:"1500", purchaseId:entries[0].id, reason:""};
  await assert.rejects(run({...refund, customerId:"other"}),/Purchase not found/);
  await assert.rejects(run({...refund, locationId:"B"}),/cannot process/);
  entries[0].locationId="B";
  await assert.rejects(run(refund),/your branch/);
  entries[0].locationId="A";
  entries[0].createdAt=new Date(Date.now()-86400000);
  await assert.rejects(run(refund),/24 hours/);
  entries[0].createdAt=new Date();
  await run(redeem);
  await assert.rejects(run(refund),/insufficient points/);
  assert.equal(entries.length,2);
});

test("salon reception redeems with the reviewed balance and price only at the assigned branch", async () => {
  const {run, entries} = fixture("rony-el-soury");
  const gift = {...redeem, claimCode:undefined, expectedBalance:"150", expectedCost:"100", requestId:randomUUID()};
  await run(purchase);
  await assert.rejects(run({...gift,locationId:"B"}), /cannot process/);
  await assert.rejects(run({...gift,expectedCost:"90"}), /price changed/);
  await assert.rejects(run(redeem), /membership/);
  assert.equal((await run(gift)).balance.toString(), "50");
  assert.equal((await run(gift)).replay, true);
  await assert.rejects(run({...gift,requestId:randomUUID()}), /balance/);
  await assert.rejects(run({...gift,expectedBalance:"50",requestId:randomUUID()}), /insufficient/);
  assert.equal(entries.length,2);
  const other = fixture();
  await other.run(purchase);
  await assert.rejects(other.run(gift), /expired/);
});

test("POINT requires service and snapshots the car once per payment", async () => {
  const {run,entries,tx}=fixture("point");
  tx.cafe.findUniqueOrThrow=()=>({slug:"point",isActive:true,loyaltyMode:"POINTS",pointsPerHundred:new Decimal(100)});
  let plate="أ ١٢٣";
  tx.vehicleRecord={findFirst:({where})=>{
    assert.deepEqual(where,{cafeId:"shop",customerId:"member"});
    return {model:"Kia",plate};
  }};
  await assert.rejects(run(purchase),/service/);
  await assert.rejects(run({...purchase,service:"  "}));
  const visit={...purchase,service:"Oil change",requestId:randomUUID()};
  assert.equal((await run(visit)).balance.toString(),"1500");
  plate="B 456";
  assert.equal((await run(visit)).replay,true);
  await run({...purchase,amount:"500",service:"فلاتر"});
  assert.deepEqual(entries.map(e=>e.serviceDetails),["Oil change · Kia · أ ١٢٣","فلاتر · Kia · B 456"]);
});

test("POINT legacy and new repeat services require confirmation without re-crediting retries", async()=>{
  const {run,tx,entries}=fixture("point");
  tx.vehicleRecord={findFirst:()=>({model:"Nissan",plate:"ABC"})};
  const oil={...purchase,service:"oil change",amount:"2000"};
  await run(oil);
  entries[0].receipt=entries[0].serviceDetails;
  delete entries[0].serviceDetails;
  const second={...oil,amount:"1000"};
  await assert.rejects(run(second),{purchaseId:entries[0].id,previousAmount:"2000"});
  assert.equal(entries.length,1);
  const confirmed={...second,confirmPurchaseId:entries[0].id,requestId:randomUUID()};
  await run(confirmed);
  assert.equal(entries[1].receipt,undefined);
  assert.equal(entries[1].serviceDetails,entries[0].receipt);
  assert.equal((await run(confirmed)).replay,true);
  await assert.rejects(run({...confirmed,requestId:randomUUID()}),{purchaseId:entries[1].id});
  assert.equal(entries.length,2);
});
