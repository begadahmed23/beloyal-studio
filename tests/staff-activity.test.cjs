/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { NextRequest } = require("next/server");
const ts = require("typescript");

const code = ts.transpileModule(readFileSync("app/api/cafe/staff/route.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(mode = "POINTS", cashier = false) {
  const calls = [];
  const route = {};
  const createdAt = new Date();
  const prisma = {
    cafeLocation: { findMany: () => [{id:"A", name:"First"}, {id:"B", name:"Second"}] },
    user: { findMany: () => [{id:"staff", name:"Test", email:"test@example.com", cashierLocationId:"B", transactions:[], _count:{transactions:0}}] },
    pointsTransaction: {
      groupBy: ({where}) => {
        assert.equal(mode, "POINTS");
        assert.deepEqual(where, {cafeId:"shop"});
        return [{actorId:"staff", _max:{createdAt}, _count:{_all:2}}];
      },
      findMany: ({where}) => {
        calls.push(where);
        return where.locationId === "B" ? [] : [{id:"p",actorId:"staff",actorName:"Test",kind:"REDEMPTION",rewardName:"Classic Butter",delta:"-100",balanceAfter:"860",createdAt}];
      },
    },
    stampTransaction: {findMany: ({where}) => { calls.push(where); return []; }},
  };
  const requireAuth = async () => ({cafeId:"shop",user:{id:"owner"},cafe:{loyaltyMode:mode},isCashier:cashier});
  new Function("exports","require",code)(route,id => id === "@/lib/business/phone-digits" ? require("./load-business.cjs")("phone-digits") : id.startsWith("@/") ? {prisma,requireAuth} : require(id));
  return {calls, get: query => route.GET(new NextRequest("https://example.test/api/cafe/staff?" + query))};
}

test("points staff totals use the ledger, branch history uses transaction location",async () => {
  const {get,calls} = fixture();
  const initial = await (await get("")).json();
  assert.equal(initial.staff[0].activityCount,2);
  assert.ok(initial.staff[0].lastActivityAt);
  assert.equal(calls.length,0);
  const a = await (await get("activity=1&branch=A&action=REDEMPTION&staffId=staff")).json();
  assert.equal(a.activity[0].description,"Classic Butter");
  assert.equal(a.activity[0].delta,"-100");
  assert.equal(a.activity[0].balanceAfter,"860");
  assert.equal(calls[0].actorId,"staff");
  assert.equal(calls[0].kind,"REDEMPTION");
  assert.equal(calls[0].locationId,"A");
  assert.equal(calls[0].cafeId,"shop");
  const b = await (await get("activity=1&branch=B")).json();
  assert.deepEqual(b.activity,[]);
  assert.equal(calls[2].type,"BIRTHDAY_REDEEM");
  assert.equal(calls[2].locationId,"B");
});
test("cashiers and foreign branches cannot access owner activity", async () => {
  assert.equal((await fixture("POINTS",true).get("activity=1")).status,403);
  assert.equal((await fixture().get("activity=1&branch=other")).status,400);
});
test("stamp businesses retain branch-specific stamp activity",async () => {
  const {get,calls} = fixture("STAMPS");
  await get("activity=1&branch=A&action=ADD");
  assert.equal(calls.length,1);
  assert.equal(calls[0].type,"ADD");
  assert.equal(calls[0].locationId,"A");
});
