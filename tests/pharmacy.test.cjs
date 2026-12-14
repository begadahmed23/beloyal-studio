/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync, mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { test } = require("node:test");
const { PrismaClient } = require("@prisma/client");
const { NextRequest } = require("next/server");
const ts = require("typescript");

function loader(mocks) {
  const cache = new Map();
  function load(filename) {
    const loaded = { exports: {} };
    if (cache.has(filename)) return cache.get(filename).exports;
    cache.set(filename, loaded);
    const code = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
    } }).outputText;
    new Function("module", "exports", "require", code)(loaded, loaded.exports, id => {
      if (Object.hasOwn(mocks, id)) return mocks[id];
      if (id.startsWith("@/")) return load(id.slice(2) + ".ts");
      if (id.startsWith(".")) return load(path.join(path.dirname(filename), id) + ".ts");
      return require(id);
    });
    return loaded.exports;
  }
  return load;
}

Object.assign(process.env, {
  PHARMACY_ENCRYPTION_KEY: "12".repeat(32), PHARMACY_APPROVED_SLUGS: "test-pharmacy",
  PHARMACY_PRIVACY_RELEASE: "synthetic-test-only",
});
const medication = "دواء تجريبي Test XR 5mg";
const request = (url, method, body, origin = "https://example.com") => new NextRequest(`https://example.com${url}`, {
  method, headers: { "Content-Type": "application/json", origin }, ...(body && { body: JSON.stringify(body) }),
});

test("UTF-8 medication names round-trip encrypted and are bound to tenant, member and medication", () => {
  const { encryptMedication, decryptMedication } = loader({ "@/lib/prisma": {} })("lib/pharmacy/medications.ts");
  const identity = { cafeId: "cafe", customerId: "member", id: "medication" };
  const encrypted = encryptMedication(medication, identity);
  assert.equal(encrypted.includes(medication), false);
  assert.notEqual(encryptMedication(medication, identity), encrypted);
  assert.equal(decryptMedication(encrypted, identity), medication);
  for (const key of Object.keys(identity)) assert.throws(() => decryptMedication(encrypted, { ...identity, [key]: "wrong" }));
});

test("pharmacy signup requires each checkbox and saves dated consent evidence", async () => {
  const created = [];
  const prisma = {
    cafe: { findUnique: async () => ({ id: "pharmacy", isActive: true, businessType: "PHARMACY" }) },
    customer: { findFirst: async () => null, create: async ({ data }) => { created.push(data); return { publicToken: "token" }; } },
  };
  const load = loader({ "@/lib/prisma": { prisma }, "@/lib/public-api-security": {
    applyPublicRateLimit: async () => null, publicApiRateLimiters: {},
  } });
  const route = load("app/api/join/[slug]/route.ts");
  const { PHARMACY_CONSENT_VERSION } = load("lib/pharmacy/consent.ts");
  const all = { privacyAccepted: true, marketingConsent: true, pharmacyConsent: PHARMACY_CONSENT_VERSION, pharmacyWalletConsent: true };
  const join = flags => route.POST(request("/api/join/test-pharmacy", "POST", {
    name: "Test member", phone: "01012345678", birthday: "1999-01-02", ...flags,
  }), { params: Promise.resolve({ slug: "test-pharmacy" }) });
  for (const flag of Object.keys(all)) assert.equal((await join({ ...all, [flag]: undefined })).status, 400, flag);
  assert.equal((await join({ ...all, pharmacyWalletConsent: false })).status, 400);
  assert.equal((await join({ ...all, phone: undefined, instagram: "handle" })).status, 400);
  assert.equal((await join({ ...all, instagram: "handle" })).status, 201);
  assert.equal(created[0].instagram, null);
  assert.equal(created.length, 1);
  assert.equal(created[0].pharmacyConsentVersion, PHARMACY_CONSENT_VERSION);
  assert.equal(created[0].pharmacyConsentAt, created[0].pharmacyWalletConsentAt);
});

test("migrated database enforces stamp transactions, tenant access, reminders, resolution and withdrawal", {
  skip: !process.env.PHARMACY_TEST_DATABASE_URL,
}, async t => {
  const prisma = new PrismaClient({ datasourceUrl: process.env.PHARMACY_TEST_DATABASE_URL });
  t.after(() => prisma.$disconnect());
  const cafe = await prisma.cafe.create({ data: {
    name: "Test Pharmacy", slug: "test-pharmacy", businessType: "PHARMACY", rewardTarget: 12,
    trialEndsAt: new Date(Date.now() + 86_400_000), pharmacyCashiersPerBranch: 2,
    locations: { create: [{ name: "فرع تجريبي" }] },
  }, include: { locations: true } });
  const branch = cafe.locations[0];
  const otherCafe = await prisma.cafe.create({ data: { name: "Other Test", slug: "other-test" } });
  const actor = await prisma.user.create({ data: { id: randomUUID(), name: "Test Staff", email: "cashier@example.test",
    role: "CASHIER", staffCafeId: cafe.id, cashierLocationId: branch.id } });
  let user = actor;
  const pushes = [];
  const googlePushes = [];
  const deviceSerials = new Set();
  let pushAccepted = 0;
  const after = [];
  const load = loader({
    "@/lib/prisma": { prisma },
    "@/lib/wallet/google": { sendGooglePharmacyUpdate: async (...args) => { googlePushes.push(args); return "sent"; } },
    "@/lib/wallet/messages": { getWalletMessage: async () => null },
    "@/lib/wallet/notification-settings": { getWalletNotificationSettings: async () => undefined },
    "@/lib/public-api-security": { applyPublicRateLimit: async () => null, publicApiRateLimiters: {} },
    "@/lib/require-active-cafe": { requireActiveCafe: async () => ({ allowed: true,
      authData: { cafeId: cafe.id, cafe, user, isCashier: user.role === "CASHIER" } }) },
    "@/lib/wallet/updates": { deviceKey: () => "test-device", registerWalletDevice: async (_device, serial) => {
      deviceSerials.add(serial);
      return 1;
    }, passKey: serial => serial, walletRedis: () => ({ smembers: async () => [...deviceSerials], hlen: async serial => deviceSerials.has(serial) ? 1 : 0 }), scheduleWalletUpdate: () => {}, notifyWalletMember: async (...args) => {
      pushes.push(args); return { accepted: pushAccepted };
    } },
    "next/server": { ...require("next/server"), after: fn => after.push(fn) },
  });
  const { PHARMACY_CONSENT_VERSION } = load("lib/pharmacy/consent.ts");
  const member = await prisma.customer.create({ data: {
    cafeId: cafe.id, name: "Test Member", birthday: new Date("1999-01-02"), memberNumber: "BL-TEST", phone: "01012345678", publicToken: "ab".repeat(24),
    pharmacyConsentVersion: PHARMACY_CONSENT_VERSION, pharmacyConsentAt: new Date(), pharmacyWalletConsentAt: new Date(),
  } });
  const regular = await prisma.customer.create({ data: { cafeId: cafe.id, name: "Regular", birthday: new Date("1999-01-02"), memberNumber: "BL-REGULAR", publicToken: "ef".repeat(24) } });
  const other = await prisma.customer.create({ data: { cafeId: otherCafe.id, name: "Other", birthday: new Date("1999-01-02"), memberNumber: "BL-OTHER", publicToken: "cd".repeat(24) } });
  const stamp = load("app/api/customers/stamp/route.ts").POST;
  const profile = load("app/api/pharmacy/profile/route.ts");
  const missing = load("app/api/pharmacy/missing/route.ts");
  const read = id => profile.POST(request("/api/pharmacy/profile", "POST", { id }));
  const checkout = body => stamp(request("/api/customers/stamp", "POST", body));
  assert.equal((await read(other.id)).status, 404);
  assert.equal((await profile.POST(request("/api/pharmacy/profile", "POST", { id: member.id }, "https://elsewhere.test"))).status, 403);
  assert.equal((await (await read(regular.id)).json()).profile, null);
  assert.equal((await checkout({ id: regular.id, purchaseAmount: 130 })).status, 400);
  assert.equal((await checkout({ id: regular.id })).status, 200);
  assert.equal((await checkout({ id: member.id })).status, 409);
  const empty = (await (await read(member.id)).json()).profile;
  assert.deepEqual(empty.medications, []);
  const visit = { revision: empty.revision, identityConfirmed: true, requestId: randomUUID(), medications: [{ name: medication, supplied: false }] };
  assert.equal((await checkout({ id: member.id, pharmacyVisit: { ...visit, identityConfirmed: undefined } })).status, 400);
  const first = await checkout({ token: `BL:${member.publicToken}`, pharmacyVisit: visit });
  assert.equal(first.status, 200, JSON.stringify(await first.clone().json()));
  assert.equal((await first.json()).customer.stamps, 1);
  assert.equal((await checkout({ id: member.id, pharmacyVisit: visit })).status, 409);
  assert.equal((await checkout({ id: member.id, pharmacyVisit: { ...visit, requestId: randomUUID() } })).status, 409);

  const current = (await (await read(member.id)).json()).profile;
  assert.equal(current.medications[0].name, medication);
  const stored = await prisma.pharmacyMedication.findFirstOrThrow({ where: { customerId: member.id } });
  assert.equal(stored.encryptedName.includes(medication), false);
  assert.equal((await checkout({ id: member.id, pharmacyVisit: {
    revision: current.revision, requestId: randomUUID(), medications: current.medications.map(item => ({ ...item, supplied: false })),
  } })).status, 200);
  assert.equal(await prisma.pharmacyMissingMedication.count(), 1);
  const outstanding = await prisma.pharmacyMissingMedication.findFirstOrThrow();
  assert.equal(outstanding.reminderDueAt.getTime() - outstanding.recordedAt.getTime(), 86_400_000);
  const stampRow = await prisma.stampTransaction.findFirstOrThrow({ where: { customerId: member.id } });
  assert.equal(stampRow.purchaseAmount, null);
  assert.equal(stampRow.locationId, branch.id);
  const { id, cafeId, customerId, medicationId, encryptedName, reminderDueAt } = outstanding;
  await assert.rejects(() => prisma.pharmacyMissingMedication.create({ data: { cafeId, customerId, medicationId, encryptedName, reminderDueAt } }),
    error => error.code === "P2002");
  const foreign = await prisma.customer.update({ where: { id: other.id }, data: { publicToken: "cd".repeat(24) } });
  assert.equal((await checkout({ token: `BL:${foreign.publicToken}` })).status, 404);

  const mark = () => missing.PATCH(request("/api/pharmacy/missing", "PATCH", { id }));
  assert.equal((await mark()).status, 200);
  assert.equal((await mark()).status, 200);
  assert.equal((await prisma.pharmacyMissingMedication.findUnique({ where: { id } })).resolution, "SUPPLIED");
  assert.equal(await prisma.pharmacyWalletJob.count({ where: { subjectId: member.id, cancelledAt: { not: null } } }), 3);
  for (const fn of after) await fn();
  assert.deepEqual(pushes, []);

  const deniedWithdrawal = await profile.DELETE(request("/api/pharmacy/profile", "DELETE", { id: member.id }));
  assert.equal(deniedWithdrawal.status, 403);
  const owner = await prisma.user.create({
    data: { id: randomUUID(), cafeId: cafe.id, name: "Test Owner", email: "owner@example.test", role: "CAFE_ADMIN" },
  });
  user = owner;
  const memberRoute = load("app/api/customers/route.ts");
  const make = (phone, pharmacyConsent, walletPairingCode) => memberRoute.POST(request("/api/customers", "POST", {
    name: "Synthetic pharmacy member", phone, birthday: "1995-10-02", privacyAccepted: true, marketingConsent: true, pharmacyConsent, walletPairingCode,
  }));
  assert.equal((await make("01098760001")).status, 400);
  const doctorConsent = { version: PHARMACY_CONSENT_VERSION, processing: true, wallet: true };
  const optedInResult = await make("01098760002", doctorConsent);
  assert.equal(optedInResult.status, 201);
  const optedIn = await optedInResult.json();
  const readOptedIn = () => prisma.customer.findUniqueOrThrow({ where: { id: optedIn.id } });
  assert.equal(await prisma.customer.count({ where: { cafeId: cafe.id, phone: "01098760001" } }), 0);
  assert.ok((await readOptedIn()).privacyAcceptedAt);
  assert.ok((await readOptedIn()).marketingConsentAt);
  assert.ok((await readOptedIn()).pharmacyWalletConsentAt);
  assert.equal(await prisma.pharmacyAudit.count({ where: {
    cafeId: cafe.id, actorId: owner.id, subjectId: optedIn.id, action: "WRITTEN_MEDICATION_AND_WALLET_CONSENT_VERIFIED",
  } }), 1);

  const signed = mkdtempSync(path.join(tmpdir(), "beloyal-test-wallet-"));
  t.after(() => rmSync(signed, { recursive: true, force: true }));
  const key = path.join(signed, "key.pem");
  const cert = path.join(signed, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert,
    "-days", "1", "-subj", "/CN=BeLoyal Synthetic Wallet"], { stdio: "ignore" });
  Object.assign(process.env, {
    APPLE_WALLET_ENABLED: "true", APPLE_WALLET_TEAM_ID: "TEAMTEST", APPLE_WALLET_PASS_TYPE_ID: "pass.com.example.test",
    APPLE_WALLET_CERT_PATH: cert, APPLE_WALLET_KEY_PATH: key, APPLE_WALLET_WWDR_PATH: cert,
    PHARMACY_NAMED_APPLE_NOTICES: "true", PHARMACY_GOOGLE_GENERIC_NOTICES: "true",
    APPLE_WALLET_SITE_URL: "https://example.com", APPLE_WALLET_WEB_SERVICE_URL: "https://example.com/service",
    APPLE_WALLET_AUTH_SECRET: "test-only-secret-value".repeat(2),
  });
  const optedProfile = (await (await read(optedIn.id)).json()).profile;
  const optedMedication = "دواء Wallet QA 25mg";
  assert.equal((await profile.PATCH(request("/api/pharmacy/profile", "PATCH", {
    member: { id: optedIn.id }, profile: { revision: optedProfile.revision, medications: [{ name: optedMedication, supplied: false }] },
  }))).status, 200);
  const claimRoute = load("app/api/pharmacy/customer-pass/route.ts");
  const setupPath = "/api/pharmacy/customer-pass";
  const startPairing = async () => {
    const response = await claimRoute.PUT(request(setupPath, "PUT"));
    assert.equal(response.status, 200);
    const cookie = response.cookies.get("__Host-beloyal_pharmacy_pairing");
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.secure, true);
    assert.equal(cookie.sameSite, "strict");
    const { code } = await response.json();
    return { code, cookie: `${cookie.name}=${cookie.value}` };
  };
  const install = (cookie) => claimRoute.GET(new NextRequest(`https://example.com${setupPath}`, {
    headers: cookie ? { cookie } : {},
  }));
  const pair = (id, code) => claimRoute.POST(request(setupPath, "POST", { member: { id }, code }));
  const legacyPairing = await startPairing();
  const otherBrowser = await startPairing();
  assert.equal((await install(legacyPairing.cookie)).status, 404);
  assert.equal((await pair(other.id, legacyPairing.code)).status, 404);
  assert.equal((await pair(optedIn.id, legacyPairing.code)).status, 200);
  assert.equal((await install()).status, 404);
  assert.equal((await install(otherBrowser.cookie)).status, 404);
  const pkpass = await install(legacyPairing.cookie);
  assert.equal(pkpass.status, 200);
  assert.equal(pkpass.headers.get("content-type"), "application/vnd.apple.pkpass");
  const pathToPass = path.join(signed, "test.pkpass");
  const { writeFileSync } = require("node:fs");
  writeFileSync(pathToPass, Buffer.from(await pkpass.arrayBuffer()));
  const readPass = () => JSON.parse(execFileSync("unzip", ["-p", pathToPass, "pass.json"], { encoding: "utf8" }));
  const detail = (pass, key) => pass.storeCard.backFields.find(field => field.key === key);
  const front = () => execFileSync("unzip", ["-p", pathToPass, "strip.png"]);
  const installed = readPass();
  assert.ok(front().length > 0);
  assert.equal(detail(installed, "pharmacy-monthly-medications").value, optedMedication);
  assert.equal((await install(legacyPairing.cookie)).status, 404);
  assert.equal((await pair(optedIn.id, otherBrowser.code)).status, 409);
  const walletService = load("app/api/wallet/service/v1/[...path]/route.ts");
  const registration = ["devices", "test-device", "registrations", installed.passTypeIdentifier, installed.serialNumber];
  const passPath = ["passes", installed.passTypeIdentifier, installed.serialNumber];
  const walletCall = (method, parts, auth, body) => walletService[method](new NextRequest(
    `https://example.com/service/v1/${parts.join("/")}`,
    { method, headers: auth ? { authorization: `ApplePass ${auth}` } : {}, ...(body ? { body: JSON.stringify(body) } : {}) },
  ), { params: Promise.resolve({ path: parts }) });
  const ordinaryRoute = load("app/api/wallet/apple/[token]/route.ts");
  const downloadOrdinary = () => ordinaryRoute.GET(new NextRequest("https://example.com/api/wallet/apple/card"), {
    params: Promise.resolve({ token: optedIn.publicToken }),
  });
  const originalDownload = await downloadOrdinary();
  assert.equal(originalDownload.status, 200);
  writeFileSync(pathToPass, Buffer.from(await originalDownload.arrayBuffer()));
  const original = readPass();
  assert.equal(original.serialNumber, optedIn.id);
  assert.equal(detail(original, "pharmacy-monthly-medications"), undefined);
  assert.notEqual(original.authenticationToken, installed.authenticationToken);
  assert.equal((await walletCall("GET", passPath, original.authenticationToken)).status, 401);
  assert.equal((await walletCall("GET", passPath, "bad-token")).status, 401);
  assert.equal((await walletCall("POST", registration, installed.authenticationToken, { pushToken: "21".repeat(32) })).status, 201);

  assert.equal((await downloadOrdinary()).status, 409);
  const originalPath = ["passes", original.passTypeIdentifier, original.serialNumber];
  const retiredDownload = await walletCall("GET", originalPath, original.authenticationToken);
  assert.equal(retiredDownload.status, 200);
  writeFileSync(pathToPass, Buffer.from(await retiredDownload.arrayBuffer()));
  const retired = readPass();
  assert.equal(retired.voided, true);
  assert.equal(retired.barcodes, undefined);
  assert.equal(detail(retired, "pharmacy-monthly-medications"), undefined);

  const staffPairing = await startPairing();
  assert.equal((await make("01098760003", undefined, staffPairing.code)).status, 400);
  const freshStaff = await make("01098760003", doctorConsent, staffPairing.code);
  assert.equal(freshStaff.status, 201);
  const staffMember = await freshStaff.json();
  assert.equal(staffMember.appleWalletPaired, true);
  assert.equal(staffMember.appleWalletPath, undefined);
  assert.equal((await install(otherBrowser.cookie)).status, 404);
  const staffInstall = await install(staffPairing.cookie);
  assert.equal(staffInstall.status, 200);
  writeFileSync(pathToPass, Buffer.from(await staffInstall.arrayBuffer()));
  const firstStaffPass = readPass();
  assert.match(firstStaffPass.serialNumber, /^pharmacy-member-/);
  assert.equal(detail(firstStaffPass, "pharmacy-monthly-medications").value, "No monthly medications recorded.");
  const unconsentedStrip = front();

  const consentRoute = load("app/api/pharmacy/consent/route.ts");
  assert.equal((await consentRoute.POST(request("/api/pharmacy/consent", "POST", {
    member: { id: staffMember.id }, consent: doctorConsent,
  }))).status, 409);
  const staffProfile = (await (await read(staffMember.id)).json()).profile;
  assert.equal((await profile.PATCH(request("/api/pharmacy/profile", "PATCH", {
    member: { id: staffMember.id }, profile: { revision: staffProfile.revision, medications: [{ name: optedMedication, supplied: false }] },
  }))).status, 200);
  const staffUpdated = await walletCall("GET", ["passes", firstStaffPass.passTypeIdentifier, firstStaffPass.serialNumber],
    firstStaffPass.authenticationToken);
  assert.equal(staffUpdated.status, 200);
  writeFileSync(pathToPass, Buffer.from(await staffUpdated.arrayBuffer()));
  assert.equal(readPass().serialNumber, firstStaffPass.serialNumber);
  assert.notDeepEqual(front(), unconsentedStrip);
  assert.equal(detail(readPass(), "pharmacy-monthly-medications").value, optedMedication);

  const joinRoute = load("app/api/join/[slug]/route.ts");
  const join = (body) => joinRoute.POST(request("/api/join/test-pharmacy", "POST", body), {
    params: Promise.resolve({ slug: "test-pharmacy" }),
  });
  const phone = "01098760004";
  const joined = await join({ name: "First Wallet Member", phone, birthday: "1995-10-02", privacyAccepted: true,
    marketingConsent: true, pharmacyConsent: PHARMACY_CONSENT_VERSION, pharmacyWalletConsent: true });
  assert.equal(joined.status, 201);
  const { token: firstToken } = await joined.json();
  const cookie = joined.cookies.get(`beloyal_pharmacy_wallet_${firstToken}`);
  assert.equal(cookie.httpOnly, true);
  const appleDownload = (token, cookies = "") => ordinaryRoute.GET(new NextRequest("https://example.com/api/wallet/apple/card", {
    headers: { cookie: cookies },
  }), { params: Promise.resolve({ token }) });
  assert.equal((await appleDownload(firstToken)).status, 409);
  assert.equal((await appleDownload(optedIn.publicToken, `beloyal_pharmacy_wallet_${optedIn.publicToken}=${cookie.value}`)).status, 409);
  const recovered = await join({ action: "recover", phone });
  assert.equal(recovered.cookies.has(cookie.name), false);
  const firstSignupPass = await appleDownload(firstToken, `${cookie.name}=${cookie.value}`);
  assert.equal(firstSignupPass.status, 200);
  writeFileSync(pathToPass, Buffer.from(await firstSignupPass.arrayBuffer()));
  assert.match(readPass().serialNumber, /^pharmacy-member-/);
  assert.equal(detail(readPass(), "pharmacy-monthly-medications"), undefined);
  const firstPass = readPass();
  const retry = await appleDownload(firstToken, `${cookie.name}=${cookie.value}`);
  assert.equal(retry.status, 200);
  writeFileSync(pathToPass, Buffer.from(await retry.arrayBuffer()));
  assert.equal(readPass().serialNumber, firstPass.serialNumber);
  const recoverPass = (token, origin = "https://example.com") => ordinaryRoute.POST(new NextRequest(
    "https://example.com/api/wallet/apple/card", { method: "POST", headers: { origin } }
  ), { params: Promise.resolve({ token }) });
  await prisma.pharmacyCustomerPass.update({ where: { serial: firstPass.serialNumber }, data: { claimUntil: new Date(Date.now() - 1000) } });
  assert.equal((await appleDownload(firstToken, `${cookie.name}=${cookie.value}`)).status, 409);
  user = actor;
  assert.equal((await recoverPass(firstToken)).status, 403);
  user = owner;
  assert.equal((await recoverPass(firstToken, "https://other.example")).status, 403);
  const recovery = await recoverPass(firstToken);
  assert.equal(recovery.status, 200);
  const recoveredCookie = recovery.cookies.get(cookie.name);
  assert.ok(recoveredCookie?.httpOnly);
  writeFileSync(pathToPass, Buffer.from(await recovery.arrayBuffer()));
  assert.equal(readPass().serialNumber, firstPass.serialNumber);
  assert.equal((await appleDownload(firstToken, `${cookie.name}=${cookie.value}`)).status, 409);
  assert.equal((await appleDownload(firstToken, `${recoveredCookie.name}=${recoveredCookie.value}`)).status, 200);
  assert.equal((await walletCall("POST", ["devices", "test-device", "registrations", firstPass.passTypeIdentifier, firstPass.serialNumber], firstPass.authenticationToken, { pushToken: "21".repeat(32) })).status, 201);
  assert.equal((await appleDownload(firstToken, `${recoveredCookie.name}=${recoveredCookie.value}`)).status, 409);
  assert.equal((await recoverPass(firstToken)).status, 409);

  const latest = (await (await read(optedIn.id)).json()).profile;
  const missed = await checkout({ id: optedIn.id, pharmacyVisit: {
    revision: latest.revision, requestId: randomUUID(), medications: latest.medications.map(item => ({ ...item, supplied: false })),
  } });
  assert.equal(missed.status, 200);
  pushAccepted = 1;
  const jobs = load("lib/pharmacy/wallet-jobs.ts");
  await jobs.runPharmacyWalletJobs({ cafeId: cafe.id, subjectId: optedIn.id });
  assert.ok(pushes.some(([serial]) => serial === installed.serialNumber));
  assert.ok(googlePushes.some(([id]) => id === optedIn.id));
  assert.equal(JSON.stringify(googlePushes).includes(optedMedication), false);
  const discovered = await walletCall("GET", registration.slice(0, -1));
  assert.deepEqual(new Set((await discovered.json()).serialNumbers), new Set([installed.serialNumber, firstPass.serialNumber]));
  const updatedPass = await walletCall("GET", passPath, installed.authenticationToken);
  assert.equal(updatedPass.status, 200);
  writeFileSync(pathToPass, Buffer.from(await updatedPass.arrayBuffer()));
  const updated = readPass();
  assert.equal(detail(updated, "pharmacy-availability").changeMessage, "%@");
  assert.match(detail(updated, "pharmacy-availability").value, /دواء Wallet QA 25mg/);
  assert.equal(detail(updated, "pharmacy-missing-items").value, optedMedication);
  assert.ok(await prisma.pharmacyWalletJob.findFirst({ where: { subjectId: optedIn.id, kind: "CUSTOMER_APPLE", completedAt: { not: null } } }));
  pushes.length = 0;
  pushAccepted = 0;
  const staffPass = await load("lib/pharmacy/apple.ts").getStaffWalletPass(cafe.id, owner.id);
  const afterResolution = (await (await read(member.id)).json()).profile;
  assert.equal(afterResolution.medications[0].supplied, true);
  const checkoutAgain = await checkout({ id: member.id, pharmacyVisit: {
    requestId: randomUUID(), revision: afterResolution.revision, medications: afterResolution.medications.map(item => ({ ...item, supplied: false })),
  } });
  assert.equal(checkoutAgain.status, 200);
  const job = await prisma.pharmacyWalletJob.findFirstOrThrow({ where: { subjectId: member.id, kind: "STAFF_APPLE", cancelledAt: null } });
  const worker = load("lib/pharmacy/wallet-jobs.ts").runPharmacyWalletJobs;
  await worker();
  assert.equal(pushes.length, 0);
  const advance = () => prisma.pharmacyWalletJob.update({ where: { id: job.id }, data: { nextRunAt: new Date(Date.now() - 60_000) } });
  await advance();
  await worker();
  assert.equal(pushes.length, 1);
  assert.equal((await prisma.pharmacyWalletJob.findUnique({ where: { id: job.id } })).completedAt, null);
  await advance();
  pushAccepted = 1;
  await worker();
  await worker();
  assert.equal(pushes.length, 2);
  assert.deepEqual(pushes[0], [staffPass, false, cafe.slug]);
  assert.ok((await prisma.pharmacyWalletJob.findUnique({ where: { id: job.id } })).completedAt);
  assert.equal((await prisma.pharmacyStaffPass.findUnique({ where: { serial: staffPass } })).noticeId, job.id);

  const edit = await profile.PATCH(request("/api/pharmacy/profile", "PATCH", {
    member: { id: member.id }, profile: { revision: current.revision, medications: current.medications.map(item => ({ ...item, name: "اسم جديد New", supplied: false })) },
  }));
  assert.equal(edit.status, 200);
  const edited = (await (await read(member.id)).json()).profile;
  assert.equal(edited.medications[0].name, "اسم جديد New");
  assert.equal(await prisma.pharmacyMissingMedication.count({ where: { customerId: member.id, resolvedAt: null } }), 1);
  assert.equal((await profile.PATCH(request("/api/pharmacy/profile", "PATCH", { member: { id: member.id },
    profile: { revision: edited.revision, medications: [] } }))).status, 200);
  assert.equal(await prisma.pharmacyMissingMedication.count({ where: { customerId: member.id, resolvedAt: null } }), 0);
  assert.equal((await profile.DELETE(request("/api/pharmacy/profile", "DELETE", { id: member.id }))).status, 200);
  assert.equal((await (await read(member.id)).json()).profile, null);
  assert.equal(await prisma.pharmacyMedication.count({ where: { customerId: member.id } }), 0);
  assert.equal(await prisma.pharmacyAudit.count({ where: { cafeId: cafe.id, action: "MEDICATION_SUPPLIED" } }), 1);
  assert.equal(JSON.stringify(await prisma.pharmacyAudit.findMany()).includes(medication), false);
});

test("catalogue normalization preserves Arabic and medication variants and rejects unsafe names", () => {
  const { medicationCatalogueName: parse } = loader({})("lib/pharmacy/catalogue-name.ts");
  for (const name of ["panadol extra", "Panadol Extra", "PANADOL\u00a0  EXTRA"]) {
    assert.equal(parse(name).key, "panadol extra");
  }
  assert.equal(parse("أموكسيل XR 500 mg").key, "أموكسيل xr 500 mg");
  assert.equal(parse("ا\u0654موكسيل").key, parse("أموكسيل").key);
  assert.notEqual(parse("Amoxil 250 mg").key, parse("Amoxil 500 mg").key);
  assert.notEqual(parse("Amoxil XR").key, parse("Amoxil IR").key);
  assert.equal(parse("أ".repeat(120)).name.length, 120);
  for (const name of [" ", "<b>Panadol</b>", "Medicine\u0000", "Medicine\u202e", "\nMedicine", "M".repeat(121), " ".repeat(120) + "A"]) {
    assert.equal(parse(name), null, name);
  }
});

test("catalogue registration, moderation and checklist resolution stay isolated under concurrent saves", {
  skip: !process.env.PHARMACY_TEST_DATABASE_URL,
}, async t => {
  const prisma = new PrismaClient({ datasourceUrl: process.env.PHARMACY_TEST_DATABASE_URL });
  t.after(() => prisma.$disconnect());
  const a = await prisma.cafe.create({ data: { name: "Catalogue Pharmacy A", slug: "catalogue-pharmacy-a", businessType: "PHARMACY" } });
  const b = await prisma.cafe.create({ data: { name: "Catalogue Pharmacy B", slug: "catalogue-pharmacy-b", businessType: "PHARMACY" } });
  const previousSlugs = process.env.PHARMACY_APPROVED_SLUGS;
  process.env.PHARMACY_APPROVED_SLUGS = [a.slug, b.slug].join(",");
  t.after(() => { process.env.PHARMACY_APPROVED_SLUGS = previousSlugs; });
  const actorId = randomUUID();
  let cafe = a;
  let role = "CASHIER";
  let authorized = true;
  const load = loader({
    "@/lib/prisma": { prisma },
    "@/lib/require-auth": { requireAuth: async () => ({ isSuperAdmin: role === "SUPER_ADMIN" }) },
    "@/lib/require-active-cafe": { requireActiveCafe: async () => authorized
      ? { allowed: true, authData: { cafeId: cafe.id, cafe, user: { id: actorId, role, cashierLocationId: "test" } } }
      : { allowed: false, status: 401, message: "Sign in." } },
    "@/lib/pharmacy/wallet-jobs": { refreshPharmacyPrivatePass() {} },
  });
  const api = load("app/api/pharmacy/catalogue/route.ts");
  const studio = load("app/api/studio/medication-catalogue/route.ts");
  const missing = load("app/api/pharmacy/missing/route.ts");
  const profileApi = load("app/api/pharmacy/profile/route.ts");
  const { readMedicationProfile, editPharmacyProfile, recordPharmacyVisit } = load("lib/pharmacy/medications.ts");
  const { PHARMACY_CONSENT_VERSION } = load("lib/pharmacy/consent.ts");
  const search = (input, origin) => api.POST(request("/api/pharmacy/catalogue", "POST", { query: input }, origin));
  const names = async input => {
    const response = await search(input);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const body = await response.json();
    assert.deepEqual(Object.keys(body), ["names"]);
    return body.names;
  };
  const review = body => studio.POST(request("/api/studio/medication-catalogue", "POST", body));
  const listing = () => studio.GET(new NextRequest("https://example.com/api/studio/medication-catalogue"));
  const customer = async (cafe, label) => {
    const row = await prisma.customer.create({ data: {
      cafeId: cafe.id, name: label, birthday: new Date("1999-01-02"), memberNumber: label,
      publicToken: randomUUID().replaceAll("-", "") + "ac".repeat(8),
      pharmacyConsentAt: new Date(), pharmacyIdentityVerifiedAt: new Date(), pharmacyConsentVersion: PHARMACY_CONSENT_VERSION,
    } });
    return { cafeId: row.cafeId, customerId: row.id };
  };
  const one = await customer(a, "CAT-1");
  const two = await customer(b, "CAT-2");
  const row = (name, supplied = true) => ({ name, supplied });
  const profile = scope => readMedicationProfile(scope, actorId);
  const save = async (scope, medications) => editPharmacyProfile(scope, actorId, {
    revision: (await profile(scope)).revision, medications,
  });
  const visit = async (scope, medications) => {
    const previous = await profile(scope);
    await prisma.$transaction(tx => recordPharmacyVisit(tx, scope, actorId, {
      revision: previous.revision, requestId: randomUUID(), medications,
    }));
  };

  const submitted = ["Panadol Extra", "أموكسيل XR 500 mg", "أموكسيل XR 250 mg", "Panadol 5%"];
  await visit(one, submitted.map(name => row(name, false)));
  assert.deepEqual((await profile(one)).medications.map(item => item.supplied), [false, false, false, false]);
  assert.ok((await names("panadlo")).includes("Panadol Extra"));
  assert.deepEqual(new Set(await names("أموكسيل")), new Set(submitted.slice(1, 3)));
  assert.equal((await names("Panadol 5%"))[0], "Panadol 5%");
  const firstMissing = await prisma.pharmacyMissingMedication.findMany({ where: one, orderBy: { medicationId: "asc" } });
  await visit(one, (await profile(one)).medications);
  assert.deepEqual(await prisma.pharmacyMissingMedication.findMany({ where: one, orderBy: { medicationId: "asc" } }), firstMissing);
  await assert.rejects(() => save(one, [row("<b>Medicine</b>")]), error => error.status === 400);
  assert.equal((await profile(one)).medications.length, 4);

  cafe = b;
  assert.deepEqual(await names("Panadol"), []);
  assert.deepEqual(await names("أموكسيل"), []);
  assert.equal((await missing.PATCH(request("/api/pharmacy/missing", "PATCH", { id: firstMissing[0].id }))).status, 404);
  assert.equal((await profileApi.POST(request("/api/pharmacy/profile", "POST", { id: one.customerId }))).status, 404);

  const three = await customer(a, "CAT-3");
  const concurrent = [save(two, [row("PANADOL EXTRA"), row("Concurrent Drug")]),
    save(three, [row(" concurrent\u00a0 drug ")])];
  await Promise.all(concurrent);
  assert.equal(await prisma.medicationCatalogueEntry.count({ where: { key: "concurrent drug" } }), 1);
  assert.equal(await prisma.medicationCatalogueSubmission.count({ where: { key: "concurrent drug" } }), 2);
  assert.equal(await prisma.medicationCatalogueEntry.count({ where: { key: "panadol extra" } }), 1);
  assert.deepEqual(await names("PANADOL"), ["PANADOL EXTRA"]);
  await visit(two, (await profile(two)).medications.map(item => ({ ...item, supplied: false })));

  cafe = a;
  const item = (await profile(one)).medications.find(item => item.name === "Panadol Extra");
  const absent = firstMissing.find(missing => missing.medicationId === item.id);
  assert.equal((await missing.PATCH(request("/api/pharmacy/missing", "PATCH", { id: absent.id }))).status, 200);
  assert.equal((await profile(one)).medications.find(row => row.id === item.id).supplied, true);
  assert.equal(await prisma.pharmacyMissingMedication.count({ where: { ...one, resolvedAt: null } }), 3);
  assert.equal(await prisma.pharmacyMissingMedication.count({ where: { ...two, resolvedAt: null } }), 2);
  assert.equal((await names("panadol extra"))[0], "Panadol Extra");

  assert.equal((await review({ action: "approve", key: "panadol extra" })).status, 403);
  assert.equal((await listing()).status, 403);
  authorized = false;
  assert.equal((await search("Panadol")).status, 401);
  authorized = true;
  assert.equal((await search("Panadol", "https://elsewhere.test")).status, 403);
  role = "SUPER_ADMIN";
  assert.equal((await search("Panadol")).status, 403);
  assert.equal((await listing()).status, 200);
  assert.equal((await review({ action: "approve", key: "panadol 5%" })).status, 200);
  assert.equal((await review({ action: "approve", key: "panadol extra" })).status, 200);
  assert.equal((await review({ action: "merge", key: "panadol extra", target: "Pending target" })).status, 400);
  await save(three, [row("Panadol Extar")]);
  assert.equal((await review({ action: "merge", key: "panadol extar", target: "Panadol Extra" })).status, 200);
  assert.equal((await profile(three)).medications[0].name, "Panadol Extar");
  assert.equal((await review({ action: "delete", key: "panadol 5%" })).status, 200);
  assert.ok((await profile(one)).medications.some(item => item.name === "Panadol 5%"));

  cafe = b;
  role = "CASHIER";
  assert.deepEqual(await names("Panadol Extar"), ["Panadol Extra"]);
  assert.equal((await search("<b>Medicine</b>")).status, 400);
  assert.equal((await search("m".repeat(121))).status, 400);
  assert.equal((await search("m".repeat(2000))).status, 413);
  const setQuota = (purpose, window, count) => prisma.medicationCatalogueLimit.upsert({
    where: { cafeId_purpose: { cafeId: b.id, purpose } },
    create: { cafeId: b.id, purpose, window, count }, update: { window, count },
  });
  await setQuota("search", Math.floor(Date.now() / 60_000), 240);
  assert.equal((await search("Panadol")).status, 429);
  await setQuota("submission", Math.floor(Date.now() / 86_400_000), 240);
  await assert.rejects(() => save(two, [row("New Quota Drug")]), error => error.status === 429);
  assert.equal(await prisma.medicationCatalogueEntry.count({ where: { key: "new quota drug" } }), 0);
  assert.equal(await prisma.pharmacyMissingMedication.count({ where: { ...two, resolvedAt: null } }), 2);
});
