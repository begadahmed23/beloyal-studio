const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const crypto = require('node:crypto');
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { GOOGLE_WALLET_ENABLED: 'true', GOOGLE_WALLET_ISSUER_ID: '123', GOOGLE_WALLET_CLIENT_EMAIL: 'test@example.com', GOOGLE_WALLET_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }), GOOGLE_WALLET_SITE_URL: 'https://example.com', GOOGLE_WALLET_LOGO_URL: 'https://example.com/logo.png' });
const member = { id: 'one', publicToken: 'a'.repeat(48), name: 'Test', memberNumber: 'BL-1', stamps: 3, rewardEarnedAt: null, cafe: { slug: 'cafe', name: 'Cafe', businessType: 'CAFE', rewardTarget: 7, rewardName: 'Cookie', backgroundColor: '#123456' } };
const calls = [];
let patchStatus = 200;
let messageStatus = 200;
let passSaved = true;
let savedMember = member;
let nextMember;
const compile = filename => ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
 compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function loadPureModule(filename) {
 const exports = {};
 vm.runInNewContext(compile(filename), { exports, require: id => id === './black-gold' ? loadPureModule('lib/business/black-gold.ts') : require(id), URLSearchParams });
 return exports;
}
const source = compile('lib/wallet/google.ts');
const moduleObject = { exports: {} };
vm.runInNewContext(source, { exports: moduleObject.exports, require: id => {
  if (id === "@/lib/business/jo" || id === "@/lib/business/bebo") return loadPureModule(id.slice(2)+".ts");
  if (id === '@/lib/business/walid-saad') return loadPureModule('lib/business/walid-saad.ts');
  if (id === '@/lib/business/black-gold') return loadPureModule('lib/business/black-gold.ts');
  if (id === './notification-settings') return { getWalletNotificationSettings: async () => undefined };
  if (id === "@/lib/hybrid/store") return {walletData:async()=>({target:10,stamps:6,rewards:[3,5,8,10].map(stamp=>({stamp})),pack:{sessions:12,used:1},title:savedMember.title,logo:"/brands/oja/logo.jpg",gold:savedMember.title==="Gold",label:"Balance",value:savedMember.value,detail:"Sessions",expiry:"Tomorrow",message:"Visit"})};
  if (id === '@/lib/prisma') return { prisma: { customer: { findUnique: async () => savedMember } } };
  if (id.includes('loyalty-target')) return loadPureModule('lib/business/loyalty-target.ts');
  if (id === '../pharmacy/branding') return loadPureModule('lib/pharmacy/branding.ts');
  if (id.startsWith('../business/')) return loadPureModule(`lib/business/${id.slice('../business/'.length)}.ts`);
  if (id.startsWith('./')) return loadPureModule(`lib/wallet/${id.slice(2)}.ts`);
  return require(id);
 }, Buffer, URL, URLSearchParams, AbortSignal, process, console,
  fetch: async (url, options) => {
    calls.push({ url, ...options });
    if (nextMember && options.method === "PATCH") { savedMember=nextMember; nextMember=undefined; }
    if (url.includes('oauth2')) return { ok: true, json: async () => ({ access_token: 'test', expires_in: 3600 }) };
    if (options.method === 'GET') return { ok: true, json: async () => ({ hasUsers: passSaved }) };
    const status = url.endsWith('/addMessage') ? messageStatus : options.method === 'PATCH' ? patchStatus : 409;
    return { ok: status === 200, status };
  },
});
const wallet = moduleObject.exports;
test('Gourmeal shows a single brand title with a monogram and the updated stamp panel', () => {
 const cafe = { ...member.cafe, name: 'Gourmeal', slug: 'goumeal', rewardTarget: 8, rewardName: 'Free Drink' };
 const brand = wallet.googleClassBrand(cafe);
 const object = wallet.googleWalletObject({ ...member, cafe });
 assert.equal(brand.programName, 'Gourmeal');
 assert.equal(brand.issuerName, 'BeLoyal');
 assert.equal(brand.hexBackgroundColor, '#294B38');
 assert.match(brand.programLogo.sourceUri.uri, /artwork\/gourmeal\?asset=icon&v=3$/);
 assert.match(brand.wideProgramLogo.sourceUri.uri, /artwork\/gourmeal\?asset=wide-icon&v=3$/);
 assert.match(object.heroImage.sourceUri.uri, /artwork\/gourmeal\?asset=google-strip&stamps=3&target=7&v=3$/);
 assert.equal(object.loyaltyPoints.balance.string, '3/7');
 assert.equal(object.linksModuleData.uris[0].description, 'Open your BeLoyal card');
 assert.equal(object.barcode.value, `BL:${member.publicToken}`);
 const ready = wallet.googleWalletObject({ ...member, cafe, rewardEarnedAt: new Date() });
 assert.equal(ready.loyaltyPoints.balance.string, '7/7');
 assert.equal(ready.loyaltyPoints.label, 'REWARD READY');
 assert.match(ready.heroImage.sourceUri.uri, /stamps=7&target=7/);
});
test('Kato and Loretto use versioned logos, the matching stamp strip, and one brand title', () => {
 for (const [slug, name, displayName, color, version] of [
   ['kato', 'Katō', 'KATŌ', '#0D2542', '1'], ['loretto', 'Loretto', 'Loretto', '#E9E4D8', '4'],
 ]) {
   const cafe = { ...member.cafe, name, slug };
   const brand = wallet.googleClassBrand(cafe);
   assert.equal(brand.programName, displayName);
   assert.equal(brand.issuerName, 'BeLoyal');
   assert.equal(brand.hexBackgroundColor, color);
   assert.equal(new URL(brand.programLogo.sourceUri.uri).search, `?asset=icon&v=${version}`);
   assert.equal(brand.classTemplateInfo.cardBarcodeSectionDetails.firstTopDetail.fieldSelector.fields[0].fieldPath, "object.textModulesData['progress']");
   const object = wallet.googleWalletObject({ ...member, cafe, rewardEarnedAt: new Date() });
   assert.match(object.heroImage.sourceUri.uri, new RegExp(`/artwork/${slug}\\?asset=google-strip&v=${version}&stamps=6&target=6$`));
   assert.equal(object.loyaltyPoints.balance.string, '6/6');
   const progress = object.textModulesData.find(field => field.id === 'progress');
   assert.equal(progress.header, 'REWARD READY');
   assert.equal(progress.body, '6/6');
   assert.equal(object.barcode.value, `BL:${member.publicToken}`);
 }
});

test('save flow signs a verifiable JWT and handles existing classes and objects', async () => {
 const url = await wallet.createGoogleWalletLink(member);
 const token = url.split('/save/')[1]; const [header, payload, signature] = token.split('.');
 assert.equal(crypto.verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url')), true);
 const data = JSON.parse(Buffer.from(payload, 'base64url'));
 assert.equal(data.typ, 'savetowallet'); assert.equal(data.payload.loyaltyObjects.length, 1);
 const object = JSON.parse(calls.find(call => call.method === 'PATCH' && call.url.includes('loyaltyObject/')).body);
 assert.equal(object.loyaltyPoints.balance.string, '3/6'); assert.equal(object.barcode.value, `BL:${member.publicToken}`);
 assert.ok(!object.id.includes(member.publicToken));
 assert.equal(object.heroImage, null);
 const brandUpdate = calls.find(call => call.method === "PATCH" && call.url.includes("loyaltyClass/"));
 assert.equal(JSON.parse(brandUpdate.body).heroImage, null);
});
test('missing passes do not get created by balance sync; API failures surface', async () => {
 calls.length = 0; patchStatus = 404; await wallet.syncGoogleWalletMember(member.id);
 assert.equal(calls.length, 1); assert.equal(calls[0].method, 'PATCH');
 patchStatus = 500; await assert.rejects(wallet.syncGoogleWalletMember(member.id));
});
test('reward state and barber target match existing loyalty rules', () => {
 const object = wallet.googleWalletObject({ ...member, stamps: 2, cafe: { ...member.cafe, businessType: 'BARBERSHOP', rewardTarget: 3 } });
 assert.equal(object.loyaltyPoints.balance.string, '2/2'); assert.equal(object.loyaltyPoints.label, 'REWARD READY');
});

test('private key copies support raw PEM, JSON strings and service-account JSON', () => {
 const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
 for (const value of [pem, JSON.stringify(pem), JSON.stringify({ private_key: pem }), pem.replace(/\n/g, '\\n')]) {
   const normalized = wallet.normalizeGoogleWalletKey(value);
   assert.doesNotThrow(() => crypto.createPrivateKey(normalized));
 }
});

test('business branding and nearby coordinates are scoped to the class', () => {
 const settings = {nearbyEnabled:true, nearbyLatitude:31.2, nearbyLongitude:29.9};
 const brand = wallet.googleClassBrand({...member.cafe, logoUrl:'https://example.com/cafe.png'}, settings);
 assert.equal(brand.programLogo.sourceUri.uri,'https://example.com/cafe.png');
 assert.equal(brand.heroImage, undefined);
 assert.equal(brand.classTemplateInfo, undefined);
 assert.equal(brand.hexBackgroundColor, "#123456");
 assert.equal(brand.merchantLocations.length, 0);
 assert.equal(wallet.googleWalletObject({ ...member, marketingConsentAt: new Date() }, settings).merchantLocations[0].latitude, 31.2);
 assert.equal(wallet.googleWalletObject({ ...member, marketingConsentAt: null }, settings).merchantLocations.length, 0);
 assert.equal(wallet.googleClassBrand(member.cafe,{nearbyEnabled:false}).merchantLocations.length,0);
});


test('MB Vape keeps its logo and refreshes the matching stamp artwork on save and sync', async () => {
 const cafe = { ...member.cafe, slug: 'mb-vape', name: 'MB Vape', businessType: 'VAPE', theme: 'COFFEE_CLASSIC',
   primaryColor: '#7B4F35', secondaryColor: '#6F4A35', backgroundColor: '#F3EDE5' };
 const brand = wallet.googleClassBrand(cafe);
 assert.equal(brand.programLogo.sourceUri.uri, 'https://example.com/api/wallet/artwork/mb-vape?asset=icon&v=2');
 assert.equal(brand.programName, 'MB Store');
 assert.equal(brand.issuerName, 'MB Store');
 const legacyObject = wallet.googleWalletObject({ ...member, cafe: { ...cafe, rewardName: 'Free Drink' } });
 assert.equal(legacyObject.textModulesData.find(field => field.id === 'reward').body, 'Member Reward');
 const discountObject = wallet.googleWalletObject({ ...member, cafe: { ...cafe, rewardName: '50%' } });
 assert.equal(discountObject.textModulesData.find(field => field.id === 'reward').body, '50%');
 assert.equal(brand.wideProgramLogo.sourceUri.uri, 'https://example.com/api/wallet/artwork/mb-vape?asset=google-logo&v=2');
 assert.equal(brand.hexBackgroundColor, '#F7F2E9');
 assert.equal(brand.heroImage, undefined);
 const imageUrl = stamps => `https://example.com/api/wallet/artwork/mb-vape?asset=strip&stamps=${stamps}&target=6`;
 patchStatus = 200;
 calls.length = 0;
 await wallet.createGoogleWalletLink({ ...member, cafe, stamps: 2 });
 const patchedClass = JSON.parse(calls.find(call => call.method === 'PATCH' && call.url.includes('/loyaltyClass/')).body);
 const displayedFields = patchedClass.classTemplateInfo.cardTemplateOverride.cardRowTemplateInfos[0].twoItems;
 assert.equal(displayedFields.startItem.firstValue.fields[0].fieldPath, 'object.accountName');
 assert.equal(displayedFields.endItem.firstValue.fields[0].fieldPath, "object.textModulesData['reward']");
 assert.equal(patchedClass.classTemplateInfo.cardBarcodeSectionDetails.firstTopDetail.fieldSelector.fields[0].fieldPath, "object.textModulesData['progress']");
 const created = JSON.parse(calls.find(call => call.method === 'POST' && call.url.endsWith('/loyaltyObject')).body);
 const patched = JSON.parse(calls.find(call => call.method === 'PATCH' && call.url.includes('/loyaltyObject/')).body);
 assert.equal(created.heroImage.sourceUri.uri, imageUrl(2));
 assert.equal(patched.heroImage.sourceUri.uri, imageUrl(2));
 assert.equal(patched.loyaltyPoints.balance.string, '2/6');
 assert.equal(patched.textModulesData.find(field => field.id === 'progress').body, '2/6 stamps');
 assert.equal(patched.barcode.value, `BL:${member.publicToken}`);
 const ready = wallet.googleWalletObject({ ...member, cafe, rewardEarnedAt: new Date() });
 assert.equal(ready.loyaltyPoints.label, 'REWARD READY');
 assert.equal(ready.heroImage.sourceUri.uri, imageUrl(6));
 for (const stamps of [3, 0]) {
   calls.length = 0;
   savedMember = { ...member, cafe, stamps };
   await wallet.syncGoogleWalletMember(member.id);
   assert.equal(JSON.parse(calls[0].body).heroImage.sourceUri.uri, imageUrl(stamps));
 }
});

test("points cards use the exact ledger balance and Firey Nash flame artwork", () => {
 const cafe = { ...member.cafe, slug: "firey-nash", name: "Firey Nash", businessType: "RESTAURANT",
   loyaltyMode: "POINTS", pointsPerHundred: "10", backgroundColor: "#171717" };
 const object = wallet.googleWalletObject({ ...member, cafe, pointsBalance: "109.900001" });
 assert.equal(object.loyaltyPoints.label, "FLAMES");
 assert.equal(object.loyaltyPoints.balance.string, "109.900001");
 assert.match(object.textModulesData[0].body, /timed reward QR/);
 assert.equal(object.linksModuleData.uris[0].description, "View rewards");
 assert.doesNotMatch(JSON.stringify(object), /per EGP|earning-rate|pointsPerHundred/i);
 assert.match(object.heroImage.sourceUri.uri, /firey-nash\/wallet-strip-v2\.png$/);
 assert.equal(object.barcode.value, `BL:${member.publicToken}`);
});

test('Google campaigns request notifications for manual and repeated birthday copy on a saved pass', async () => {
 calls.length = 0;
 const birthday = 'Happy birthday! Thanks for being part of Gourmeal.';
 const messages = [['manual', 'Come for coffee & more'], ['birthday', birthday], ['birthday-repeat', birthday]];
 for (const [id, message] of messages) {
   assert.equal(await wallet.sendGoogleWalletMessage(member.id, id, 'Gourmeal', message), true);
 }
 const sends = () => calls.filter(call => call.url.endsWith('/addMessage'));
 assert.equal(sends().length, 3);
 for (const [index, call] of sends().entries()) {
   const [id, message] = messages[index];
   assert.equal(call.url, `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${wallet.googleWalletObject(member).id}/addMessage`);
   assert.deepEqual(JSON.parse(call.body), {
     message: { id, header: 'Gourmeal', body: message.replace('&', '&amp;'), messageType: 'TEXT_AND_NOTIFY' },
   });
 }
 messageStatus = 429;
 await assert.rejects(wallet.sendGoogleWalletMessage(member.id, 'rate-limited', 'Gourmeal', birthday), { stage: 'message', status: 429 });
 assert.equal(sends().length, 4);
 passSaved = false;
 assert.equal(await wallet.sendGoogleWalletMessage(member.id, 'unsaved', 'Gourmeal', birthday), false);
 assert.equal(sends().length, 4);
});

test("pharmacy Google art uses capsule slots and pharmacy updates contain generic text", async () => {
 const cafe = { ...member.cafe, name: "Test Pharmacy", slug: "test-pharmacy", businessType: "PHARMACY", backgroundColor: "#FFF6E7" };
 const object = wallet.googleWalletObject({ ...member, cafe });
 assert.match(object.heroImage.sourceUri.uri, /artwork\/pharmacy\?stamps=3&target=6$/);
 assert.equal(wallet.googleClassBrand(cafe).hexBackgroundColor, "#FFF6E7");
 messageStatus = 200;
 passSaved = true;
 assert.equal(await wallet.sendGooglePharmacyUpdate("one", "sample-job", cafe.name), "sent");
 assert.deepEqual(JSON.parse(calls.at(-1).body).message, {
   id: "sample-job", header: cafe.name, body: "Please contact the pharmacy for a private update about your visit.", messageType: "TEXT_AND_NOTIFY",
 });
});
test('Hybrid PATCH keeps class, object and barcode across tiers',async()=>{
 const old=savedMember
 try{
 const objects=[]
 for(const title of ['Standard','Gold','Standard']){
 savedMember={...member,title,value:title==='Gold'?'680':'6',cafe:{...member.cafe,loyaltyMode:'HYBRID',businessType:'PILATES'}}
 patchStatus=200
 await wallet.syncGoogleWalletMember(member.id)
 const call=calls.at(-1);assert.equal(call.method,'PATCH')
 const body=JSON.parse(call.body);assert.ok(body.loyaltyPoints.label.startsWith(title))
 const art = new URL(body.heroImage.sourceUri.uri)
 assert.equal(art.pathname,"/api/wallet/artwork/oja")
 assert.equal(art.searchParams.get("v"),"4")
 assert.equal(art.searchParams.get("tier"),title.toLowerCase())
 if(title==="Gold")assert.equal(art.searchParams.get("left"),"11")
 else {assert.equal(art.searchParams.get("count"),"6");assert.equal(art.searchParams.get("stars"),"3,5,8,10")}
 assert.equal(body.linksModuleData.uris[0].description,"Rewards & Referrals")
 objects.push([body.id,body.classId,body.barcode.value])
 }
 assert.deepEqual(objects[0],objects[1])
 assert.deepEqual(objects[0],objects[2])
 }finally{savedMember=old}
})
test('Hybrid Google status for paused validity does not advertise a stale expiration',()=>{
 const fields=wallet.hybridGoogleFields({title:"Gold",label:"Points",value:"580",detail:"Frozen · 10 of 12 sessions left",expiryLabel:"Validity",expiry:"Paused · 13 days left",message:"Package frozen"})
 assert.equal(fields.textModulesData[0].body,"Validity · Paused · 13 days left")
 assert.equal(fields.textModulesData[1].body,"Package frozen")
})

test("A delayed Hybrid PATCH rechecks a newer committed tier and repairs the same object", async()=>{
 const old=savedMember, start=calls.length
 try{
  savedMember={...member,title:"Gold",updatedAt:new Date(1000),value:"680",cafe:{...member.cafe,loyaltyMode:"HYBRID",businessType:"PILATES"}}
  nextMember={...savedMember,updatedAt:new Date(2000),title:"Standard",value:"5"}
  patchStatus=200
  await wallet.syncGoogleWalletMember(member.id)
  const patches=calls.slice(start).filter(x=>x.method==="PATCH").map(x=>JSON.parse(x.body))
  assert.equal(patches.length,2)
  assert.equal(patches[0].id,patches[1].id)
  assert.equal(patches[0].barcode.value,patches[1].barcode.value)
  assert.match(patches[1].loyaltyPoints.label,/^Standard/)
 }finally{savedMember=old;nextMember=undefined}
})

test("OJA class places balance and reward status on the front",()=>{
 const brand=wallet.googleClassBrand({...member.cafe,slug:"oja",loyaltyMode:"HYBRID",name:"OJA"});
 assert.equal(brand.programName,"OJA Club");
 const rows=brand.classTemplateInfo.cardTemplateOverride.cardRowTemplateInfos;
 assert.equal(rows[0].twoItems.endItem.firstValue.fields[0].fieldPath,"object.textModulesData['balance']");
 assert.equal(rows[1].oneItem.item.firstValue.fields[0].fieldPath,"object.textModulesData['status']");
});

test("CUT N’ SHAVE Google Wallet shows both milestone states",()=>{
 const cafe={...member.cafe,slug:"cut-n-shave",businessType:"BARBERSHOP",rewardTarget:11,milestoneAt:5,milestoneLabel:"20%",milestoneReward:"20% discount"};
 for(const milestoneUsed of [false,true]){
   const object=wallet.googleWalletObject({...member,cafe,stamps:5,milestoneUsed});
   const params=new URL(object.heroImage.sourceUri.uri).searchParams;
   assert.equal(params.get("l"),"20%");
   assert.equal(params.get("u"),milestoneUsed?"1":"0");
   assert.equal(object.loyaltyPoints.balance.string,"5/10");
 }
});

test('transaction alerts are separate from silent refreshes and redemption messages', async () => {
  patchStatus = messageStatus = 200;
  passSaved = true;
  for (const loyaltyMode of ['STAMPS', 'POINTS', 'HYBRID']) {
    savedMember = { ...member, pointsBalance: 50, cafe: { ...member.cafe, loyaltyMode } };
    calls.length = 0;
    await wallet.syncGoogleWalletMember(member.id, 'balance');
    assert.equal(JSON.parse(calls.find(c => c.method === 'PATCH').body).notifyPreference, 'notifyOnUpdate');
    calls.length = 0;
    await wallet.syncGoogleWalletMember(member.id);
    assert.equal(JSON.parse(calls[0].body).notifyPreference, undefined);
    calls.length = 0;
    await wallet.syncGoogleWalletMember(member.id, 'redemption');
    assert.equal(JSON.parse(calls[0].body).notifyPreference, undefined);
    assert.equal(calls.filter(c => c.url.endsWith('/addMessage')).length, 1);
    assert.equal(JSON.parse(calls.at(-1).body).message.messageType, 'TEXT_AND_NOTIFY');
  }
  savedMember = member;
  passSaved = false;
  calls.length = 0;
  await wallet.syncGoogleWalletMember(member.id, 'redemption');
  assert.ok(!calls.some(c => c.url.endsWith('/addMessage')));
  passSaved = true;
  patchStatus = 429;
  calls.length = 0;
  await assert.rejects(wallet.syncGoogleWalletMember(member.id, 'balance'));
  assert.equal(calls.length, 2);
  assert.equal(JSON.parse(calls[1].body).notifyPreference, undefined);
  patchStatus = 200;
});
