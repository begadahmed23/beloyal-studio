/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { PrismaClient } = require("@prisma/client");
const { NextRequest } = require("next/server");
const ts = require("typescript");

function loader(mocks) {
  const cache = new Map();
  function load(filename) {
    const module = { exports: {} };
    if (cache.has(filename)) return cache.get(filename).exports;
    cache.set(filename, module);
    const code = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
    } }).outputText;
    new Function("module", "exports", "require", code)(module, module.exports, id => {
      if (Object.hasOwn(mocks, id)) return mocks[id];
      if (id.startsWith("@/")) return load(id.slice(2) + ".ts");
      if (id.startsWith(".")) return load(path.join(path.dirname(filename), id) + ".ts");
      return require(id);
    });
    return module.exports;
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
  assert.equal((await join(all)).status, 201);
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
  let pushAccepted = 0;
  const after = [];
  const load = loader({
    "@/lib/prisma": { prisma },
    "@/lib/require-active-cafe": { requireActiveCafe: async () => ({ allowed: true,
      authData: { cafeId: cafe.id, cafe, user, isCashier: user.role === "CASHIER" } }) },
    "@/lib/wallet/updates": { scheduleWalletUpdate: () => {}, notifyWalletMember: async (...args) => {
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
  assert.equal((await checkout({ id: regular.id, purchaseAmount: 130 })).status, 200);
  assert.equal((await checkout({ id: member.id })).status, 409);
  const empty = (await (await read(member.id)).json()).profile;
  assert.deepEqual(empty.medications, []);
  const visit = { revision: empty.revision, identityConfirmed: true, requestId: randomUUID(), medications: [{ name: medication, supplied: false }] };
  assert.equal((await checkout({ id: member.id, pharmacyVisit: { ...visit, identityConfirmed: undefined } })).status, 400);
  const first = await checkout({ token: `BL:${member.publicToken}`, purchaseAmount: 139.99, pharmacyVisit: visit });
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
  const stampRow = await prisma.stampTransaction.findFirstOrThrow({ where: { customerId: member.id, purchaseAmount: { not: null } } });
  assert.equal(stampRow.purchaseAmount.toFixed(2), "139.99");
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
  Object.assign(process.env, {
    APPLE_WALLET_ENABLED: "true", APPLE_WALLET_TEAM_ID: "TEAMTEST", APPLE_WALLET_PASS_TYPE_ID: "pass.com.example.test",
    APPLE_WALLET_CERT_PATH: "test", APPLE_WALLET_KEY_PATH: "test", APPLE_WALLET_WWDR_PATH: "test",
    APPLE_WALLET_SITE_URL: "https://example.com", APPLE_WALLET_WEB_SERVICE_URL: "https://example.com/service",
    APPLE_WALLET_AUTH_SECRET: "test-only-secret-value".repeat(2),
  });
  const staffPass = await load("lib/pharmacy/apple.ts").getStaffWalletPass(cafe.id, owner.id);
  const checkoutAgain = await checkout({ id: member.id, pharmacyVisit: {
    requestId: randomUUID(), revision: current.revision, medications: current.medications.map(item => ({ ...item, supplied: false })),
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
  assert.equal(await prisma.pharmacyMissingMedication.count({ where: { resolvedAt: null } }), 1);
  assert.equal((await profile.PATCH(request("/api/pharmacy/profile", "PATCH", { member: { id: member.id },
    profile: { revision: edited.revision, medications: [] } }))).status, 200);
  assert.equal(await prisma.pharmacyMissingMedication.count({ where: { resolvedAt: null } }), 0);
  assert.equal((await profile.DELETE(request("/api/pharmacy/profile", "DELETE", { id: member.id }))).status, 200);
  assert.equal((await (await read(member.id)).json()).profile, null);
  assert.equal(await prisma.pharmacyMedication.count({ where: { customerId: member.id } }), 0);
  assert.equal(await prisma.pharmacyAudit.count({ where: { cafeId: cafe.id, action: "MEDICATION_SUPPLIED" } }), 1);
  assert.equal(JSON.stringify(await prisma.pharmacyAudit.findMany()).includes(medication), false);
});
