const {test} = require("node:test");
const assert = require("node:assert/strict");
const loadBusiness = require("./load-business.cjs");
const {phoneSearch} = loadBusiness("phone-digits");
const {registerInvitation, creditInvitation} = loadBusiness("salon-referrals");

test("pasted Egyptian phones work with Arabic, Persian and Latin digits", () => {
  for (const value of ["+20 (100) 123-4567", "‎٠١٠٠١٢٣٤٥٦٧", "۰۰۲۰۱۰۰۱۲۳۴۵۶۷", "+20 01001234567"]) {
    assert.equal(phoneSearch(value), "01001234567");
  }
  assert.equal(phoneSearch("٠١٠٠"), "0100");
  assert.equal(phoneSearch("BL-A123DCFE"), "");
});

test("a referral must be a different member in the same business", async () => {
  const members = [{id:"friend",cafeId:"a",phone:"01001234567"}, {id:"other",cafeId:"b",phone:"01001234568"}];
  const tx = {customer:{findFirst:async ({where}) => members.find(m=>m.cafeId===where.cafeId && m.phone===where.phone)}};
  for (const m of members) {
    await assert.rejects(registerInvitation(tx,"a","friend",members[0].phone,m.phone), /Invalid referral/);
  }
});

test("a first sale awards 200 once, including after refund or rejoining under the same phone", async () => {
  const before = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "test-only";
  try {
    const sale = {id:"sale",cafeId:"salon",actorId:"staff",actorName:"Cashier",locationId:"branch",requestHash:"test"};
    let balance = 50;
    const ledger = [];
    const tx = {
      customer:{update:async ({where,data})=>{
        assert.deepEqual(where.cafeId_id,{cafeId:"salon",id:"referrer"});
        balance+=data.pointsBalance.increment;
        return {pointsBalance:balance};
      }},
      pointsTransaction:{
        findFirst:async ({where})=>ledger.find(e=>e.kind===where.kind && e.customerId===where.customerId && e.id!==where.id.not),
        findUnique:async ({where})=>ledger.find(e=>e.requestId===where.cafeId_requestId.requestId),
        create:async ({data})=>ledger.push(data)
      }
    };
    const credit = (id,friend="friend")=>creditInvitation(tx,{...sale,id},friend,"01001234567","referrer");
    ledger.push({...sale,kind:"PURCHASE",customerId:"friend"});
    assert.equal(await credit("sale"), "referrer");
    assert.equal(await credit("sale"), undefined);
    ledger.push({kind:"REFUND",purchaseId:"sale",customerId:"friend"});
    assert.equal(await credit("sale2"), undefined);
    assert.equal(await credit("sale3","rejoined"), undefined);
    assert.equal(balance,250);
    const bonuses = ledger.filter(e=>e.kind==="REFERRAL");
    assert.equal(bonuses.length,1);
    assert.equal(bonuses[0].purchaseId,"sale");
    assert.equal(bonuses[0].amount,undefined);
    assert.equal(bonuses[0].delta,200);
    assert.ok(!bonuses[0].requestId.includes("01001234567"));
  } finally {
    if (before===undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = before;
  }
});

test("All Egyptian businesses accept full pastes without truncating an invalid number", () => {
  const {egyptianPhonePaste} = loadBusiness("phone-digits");
  for (const value of ["+20 100 123 4567", "00201001234567", "٠١٠٠١٢٣٤٥٦٧", "+٢٠ (٠)١٠٠ ١٢٣ ٤٥٦٧"]) {
    assert.equal(egyptianPhonePaste(value), "01001234567");
  }
  assert.equal(egyptianPhonePaste("010012345678"), null);
  assert.equal(egyptianPhonePaste("+20 100 123 45678"), null);
  assert.equal(egyptianPhonePaste("123"), undefined);
  for (const [path,id] of [["app/join/[slug]/join-form.tsx","customer-phone"],["components/customers/NewCustomerDialog.tsx","new-member-phone"]]) {
    const field = require("node:fs").readFileSync(path,"utf8").split('id="'+id+'"')[1].split("/>")[0];
    assert.match(field,/maxLength=\{jordan \? \d+ : 11\}/);
    assert.match(field,/pasteEgyptianMobile/);
    assert.doesNotMatch(field,/rony \?|salon \?/);
  }
});
