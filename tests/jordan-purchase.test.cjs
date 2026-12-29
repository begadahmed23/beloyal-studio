const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { NextRequest } = require("next/server");
const load = require("./load-business.cjs");

function setup(slug, isCashier) {
  const rows = [];
  const cafe = {id:"shop", slug, spendingTrackingEnabled:true, rewardTarget:11,
    businessType:slug === "cut-n-shave" ? "BARBERSHOP" : "STORE"};
  const authData = {cafeId:cafe.id,cafe,isCashier,user:{id:"staff",cashierLocationId:"branch"}};
  const customer = {id:"member",stamps:0};
  const prisma = {
    customer:{findFirst:async()=>customer,updateMany:async()=>({count:1}),findUniqueOrThrow:async()=>customer},
    $transaction:fn=>fn(prisma),
    stampTransaction:{
      create:async({data})=>{rows.push(data);return {createdAt:new Date()}},
      aggregate:async()=>({_count:{id:rows.length},_sum:{purchaseAmount:rows[0].purchaseAmount}}),
      findMany:async({select,where})=>{
        assert.equal(where.cafeId,cafe.id);
        assert.equal(where.customerId,customer.id);
        return rows.map(row=>({...row,description:select.description ? row.description : undefined}));
      }
    }
  };
  function route(path){
    const exports={};
    const source=fs.readFileSync("app/api/"+path+"/route.ts","utf8");
    const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    new Function("exports","require",code)(exports,id=>{
      if(id==="@/lib/prisma")return {prisma};
      if(id==="@/lib/require-active-cafe")return {requireActiveCafe:async()=>({allowed:true,authData})};
      if(id==="@/lib/require-auth")return {requireAuth:async()=>authData};
      if(id==="@/lib/wallet/updates")return {scheduleWalletUpdate(){}};
      if(id.startsWith("@/lib/business/"))return load(id.split("/").pop());
      if(id.startsWith("@/lib/pharmacy/"))return {pharmacyVisitInput:require("zod").z.never(),PharmacyError:Error};
      return require(id);
    });
    return exports;
  }
  const {POST}=route("customers/stamp");
  const {GET}=route("spending/customer/[id]");
  return {rows,authData,stamp:body=>POST(new NextRequest("https://example.test/api/customers/stamp",
    {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:customer.id,...body})})),
    history:()=>GET(new NextRequest("https://example.test/"),{params:Promise.resolve({id:customer.id})})};
}
for(const [slug,item] of [["cut-n-shave","قص شعر"],["luxurious-phone","كفر iPhone"]]){
  test(slug+" pairs the purchase with its stamp and limits history to owners",async()=>{
    const {rows,authData,stamp,history}=setup(slug,true);
    for(const body of [{purchaseAmount:15},{purchaseItem:item},{purchaseItem:" ",purchaseAmount:10},{purchaseItem:"a".repeat(121),purchaseAmount:10}]){
      assert.equal((await stamp(body)).status,400);
    }
    assert.equal(rows.length,0);
    const saved=await stamp({purchaseAmount:12.5,purchaseItem:" "+item+" "});
    assert.equal(saved.status,200,await saved.text());
    assert.equal(rows[0].customerId,"member");
    assert.equal(rows[0].locationId,"branch");
    assert.equal((await history()).status,403);
    authData.isCashier=false;
    const {recent}=await (await history()).json();
    assert.equal(recent[0].purchaseItem,item);
    assert.equal(recent[0].amount,12.5);
    assert.equal((await stamp({purchaseAmount:null})).status,200);
  });
}
test("Other stores retain amount-only checkout",async()=>{
  const {stamp}=setup("other",false);
  assert.equal((await stamp({purchaseAmount:15})).status,200);
  assert.equal((await stamp({purchaseAmount:15,purchaseItem:"case"})).status,400);
});
