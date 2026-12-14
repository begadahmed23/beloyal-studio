/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { NextRequest } = require("next/server");
const ts = require("typescript");

function compile(file, resolve) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  new Function("exports","require",code)(exports,resolve);
  return exports;
}

function setup(role = "CAFE_ADMIN", stamps = 0, other = false) {
  const writes = [];
  const auth = { user:{id:"owner", role}, cafeId:"shop", isCashier:role==="CASHIER" };
  const tx = {
    $queryRaw:()=>[{storeLimit:2}],
    user:{
      findFirst:({where})=>{
        if (where.role==="CAFE_ADMIN") return {id:"owner"};
        assert.equal(where.role,"CASHIER");
        assert.equal(where.OR[0].staffCafeId,"shop");
        if (other) return null;
        return {id:"staff",staffCafeId:"shop",isEnabled:true,_count:{transactions:stamps}};
      },
      delete:({where})=>writes.push(["delete",where.id]),
      update:({data})=>{ writes.push(["update",data]); return {id:"staff"}; },
    },
    session:{deleteMany:({where})=>writes.push(["sessions",where.userId])},
    account:{deleteMany:({where})=>writes.push(["credentials",where.userId])},
  };
  const capacity = compile("lib/business/store-capacity.ts",()=>({prisma:{$transaction:run=>run(tx)}}));
  const route = compile("app/api/cafe/staff/[userId]/route.ts",id=>
    id.endsWith("store-capacity") ? capacity : id.endsWith("require-auth") ? {requireAuth:async()=>auth} : require(id));
  const send=(method,userId="staff",origin="https://example.test")=>route[method](
    new NextRequest("https://example.test/staff",{method,headers:{origin},body:JSON.stringify({isEnabled:false})}),
    {params:Promise.resolve({userId})});
  return {send,writes};
}

test("disabling a cashier revokes sessions without removing credentials",async()=>{
  const {send,writes}=setup();
  assert.equal((await send("PATCH")).status,200);
  assert.deepEqual(writes[0],["sessions","staff"]);
  assert.equal(writes[1][1].isEnabled,false);
  assert.equal(writes.length,2);
});

test("owner deletion removes the login and keeps transaction attribution",async()=>{
  const direct=setup();
  assert.equal((await direct.send("DELETE")).status,200);
  assert.deepEqual(direct.writes,[["delete","staff"]]);
  const historical=setup("CAFE_ADMIN",1);
  assert.equal((await historical.send("DELETE")).status,200);
  assert.deepEqual(historical.writes.map(x=>x[0]),["sessions","credentials","update"]);
  assert.equal(historical.writes[2][1].isEnabled,false);
  assert.equal(historical.writes[2][1].staffCafeId,null);
});

test("cashier, self, wrong origin and foreign cashier deletion are rejected",async()=>{
  const cashier=setup("CASHIER"), owner=setup(), foreign=setup("CAFE_ADMIN",0,true);
  assert.equal((await cashier.send("DELETE")).status,403);
  assert.equal((await owner.send("DELETE","owner")).status,403);
  assert.equal((await owner.send("DELETE","staff","https://other.test")).status,403);
  assert.equal((await foreign.send("DELETE")).status,404);
  assert.equal([...cashier.writes,...owner.writes,...foreign.writes].length,0);
});
