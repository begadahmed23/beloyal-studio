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
const purchase = { ...base, kind: "PURCHASE", amount: "1500", receipt: " a-١٢٣ " };
const redeem = { ...base, kind: "REDEMPTION", rewardId: "meal", claimCode: "a".repeat(48) };
function fixture() {
  const entries = [];
  const member = { pointsBalance: new Decimal(0) };
  const claim = { code: redeem.claimCode, cost: new Decimal(100), expiresAt: new Date(Date.now()+300000), consumedAt: null };
  const tx = {
    $queryRaw: () => [{ storeLimit: 2 }],
    cafe: { findUniqueOrThrow: () => ({ isActive: true, loyaltyMode: "POINTS", pointsPerHundred: new Decimal(10) }) },
    user: { findFirst: ({where}) => {
      assert.equal(where.role, "CASHIER");
      assert.equal(where.isEnabled, true);
      return { name: "Test cashier", cashierLocationId: "A" };
    } },
    cafeLocation: { findFirst: ({where}) => ({ id: where.id }) },
    customer: { findUnique: () => member, update: ({data}) => Object.assign(member, data) },
    pointsTransaction: {
      findUnique: ({where}) => entries.find(row => Object.entries(Object.values(where)[0]).every(([k,v]) => row[k] === v)),
      create: ({data}) => { entries.push(data); return data; },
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
  return { run, entries, claim };
}

test("cashier requires a receipt, handles retries, and rejects duplicate bills across members", async () => {
  const {run, entries} = fixture();
  for (const receipt of [undefined, "", "   ", "#"]) await assert.rejects(run({...purchase, receipt}), {name:"ZodError"});
  const order = {...purchase, requestId:randomUUID()};
  assert.equal((await run(order)).balance.toString(), "150");
  assert.equal((await run(order)).replay, true);
  await assert.rejects(run({...purchase, customerId:"other", receipt:"A-123"}), /already recorded/);
  assert.equal(entries.length, 1);
  assert.equal((await run({...purchase, receipt:"A-124"})).balance.toString(), "300");
});

test("cashier cannot change branch or refund", async () => {
  const {run} = fixture();
  await assert.rejects(run({...purchase, locationId:"B"}), /cannot process/);
  await assert.rejects(run({...base, kind:"REFUND", purchaseId:"p", amount:"100", reason:"return"}), /cannot process/);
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
