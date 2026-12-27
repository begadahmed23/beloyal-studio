const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const ts = require("typescript");
const { NextRequest } = require("next/server");

function compileRoute(filename) {
  return ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

test("new members record a valid signup store and existing cards keep their source", async () => {
  const member = { id: "member", publicToken: "token", phone: "01012345678" };
  const locations = new Map([
    ["mb:zeitoun", { id: "zeitoun", archivedAt: null }],
    ["mb:oldbranch", { id: "oldbranch", archivedAt: new Date() }],
    ["other:foreign", { id: "foreign", archivedAt: null }],
  ]);
  const creates = [];
  let existing = null;
  let locationLookups = 0;
  const prisma = {
    cafe: { findUnique: async () => ({ id: "mb", isActive: true }) },
    cafeLocation: { findUnique: async ({ where }) => {
      locationLookups++;
      const { cafeId, id } = where.cafeId_id;
      const location = locations.get(`${cafeId}:${id}`);
      return location?.archivedAt === where.archivedAt ? location : null;
    } },
    customer: {
      findFirst: async () => existing,
      create: async ({ data }) => { creates.push(data); return member; },
    },
  };
  const route = {};
  new Function("exports", "require", compileRoute("app/api/join/[slug]/route.ts"))(route, id => {
    if (id === "@/lib/prisma") return { prisma };
    if (id === "@/lib/public-api-security") {
      return { applyPublicRateLimit: async () => null, publicApiRateLimiters: {} };
    }
    if (id === "@/lib/pharmacy/wallet-enrollment") return { pharmacyWalletEnrollmentEnabled: () => false };
    if (id.startsWith("@/lib/pharmacy/")) {
      const exports = {};
      new Function("exports", "require", compileRoute(id.slice(2) + ".ts"))(exports, require);
      return exports;
    }
    if (id === "@/lib/business/jordan") return require("./load-business.cjs")("jordan");
    return require(id);
  });

  const join = (locationId, action = "join") => route.POST(new NextRequest("https://example.com/api/join/mb-vape", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, locationId, name: "New Member", phone: member.phone,
      birthday: "2000-01-01", privacyAccepted: true, marketingConsent: true }),
  }), { params: Promise.resolve({ slug: "mb-vape" }) });

  assert.equal((await join("zeitoun")).status, 201);
  assert.equal(creates[0].joinLocationId, "zeitoun");
  assert.equal((await join("foreign")).status, 201);
  assert.equal(creates[1].joinLocationId, undefined);
  assert.equal((await join(undefined)).status, 201);
  assert.equal(creates[2].joinLocationId, undefined);
  assert.equal((await join("oldbranch")).status, 201);
  assert.equal(creates[3].joinLocationId, undefined);

  existing = member;
  assert.equal((await join("zeitoun")).status, 200);
  assert.equal((await join("zeitoun", "recover")).status, 200);
  assert.equal(creates.length, 4);
  assert.equal(locationLookups, 3);
});

test("only the owning business admin can remove a store, and adding its name restores it", async () => {
  const store = { id: "greenplaza", cafeId: "gourmeal", name: "Green Plaza", archivedAt: null };
  let cafeId = "other";
  let role = "CAFE_ADMIN";
  let activeStores = 1;
  const route = {};
  const capacity = {};
  const prisma = { cafeLocation: {
    updateMany: async ({ where, data }) => {
      if (store.id !== where.id || store.cafeId !== where.cafeId || store.archivedAt !== where.archivedAt) return { count: 0 };
      store.archivedAt = data.archivedAt;
      activeStores--;
      return { count: 1 };
    },
    findUnique: async ({ where }) => where.cafeId_name.name === store.name ? store : null,
    count: async () => activeStores,
    upsert: async ({ where, update }) => {
      assert.deepEqual(where, { cafeId_name: { cafeId: "gourmeal", name: "Green Plaza" } });
      store.archivedAt = update.archivedAt;
      return { id: store.id, name: store.name };
    },
  }, user: { findMany: async () => [] } };
  prisma.$transaction = callback => callback({
    ...prisma,
    $queryRaw: async (_query, id) => {
      assert.equal(id, cafeId);
      return [{ storeLimit: 1 }];
    },
  });
  new Function("exports", "require", compileRoute("lib/business/store-capacity.ts"))(capacity,
    id => id === "@/lib/prisma" ? { prisma } : require(id));
  new Function("exports", "require", compileRoute("app/api/cafe/locations/route.ts"))(route, id => {
    if (id === "@/lib/require-active-cafe") {
      return { requireActiveCafe: async () => ({ allowed: true, authData: { cafeId, user: { role } } }) };
    }
    if (id === "@/lib/prisma") return { prisma };
    if (id === "@/lib/business/store-capacity") return capacity;
    if (id === "@/lib/business/jordan") return require("./load-business.cjs")("jordan");
    return require(id);
  });
  const change = (method, body) => route[method](new NextRequest("https://example.com/api/cafe/locations", {
    method, headers: { "Content-Type": "application/json", origin: "https://example.com" }, body: JSON.stringify(body),
  }));
  assert.equal((await change("DELETE", { id: store.id })).status, 404);
  assert.equal(store.archivedAt, null);
  cafeId = "gourmeal";
  role = "CASHIER";
  assert.equal((await change("DELETE", { id: store.id })).status, 403);
  role = "CAFE_ADMIN";
  assert.equal((await change("POST", { name: "Second store" })).status, 409);
  assert.equal((await change("POST", { name: "Green Plaza" })).status, 200);
  assert.equal((await change("DELETE", { id: store.id })).status, 204);
  assert.ok(store.archivedAt instanceof Date);
  const restored = await change("POST", { name: "Green  Plaza" });
  assert.equal(restored.status, 200);
  assert.equal((await restored.json()).location.id, store.id);
  assert.equal(store.archivedAt, null);
});

test("the pharmacy cashier limit is configurable and existing businesses retain five slots per branch", async () => {
  const capacity = {};
  new Function("exports", "require", compileRoute("lib/business/store-capacity.ts"))(capacity,
    id => id === "@/lib/prisma" ? { prisma: {} } : require(id));
  const cashiers = [{ cashierLocationId: "greenplaza" }];
  const locations = [{ id: "greenplaza" }, { id: "secondstore" }];
  let perBranch = 1;
  const db = {
    cafe: { findUniqueOrThrow: async () => ({ pharmacyCashiersPerBranch: perBranch }) },
    user: { findMany: async ({ where }) => {
      assert.equal(where.OR[0].staffCafeId, "gourmeal");
      return cashiers;
    } },
    cafeLocation: { findMany: async ({ where }) => {
      assert.deepEqual(where, { cafeId: "gourmeal", archivedAt: null });
      return locations;
    } },
  };
  const branch = (limit, request, requireSelection) =>
    capacity.getCashierLocation(db, "gourmeal", limit, request, requireSelection);
  await assert.rejects(() => branch(1, "secondstore"), { status: 409, message: /cashier account limit/ });
  await assert.rejects(() => branch(2, "greenplaza"), { status: 409, message: /limit of 1 active cashier/ });
  await assert.rejects(() => branch(2, "foreign"), { status: 400 });
  assert.equal(await branch(2, "secondstore"), "secondstore");
  assert.equal(await branch(2, "", false), "secondstore");
  cashiers.push({ cashierLocationId: "secondstore" });
  await assert.rejects(() => branch(2, ""), { status: 409 });
  perBranch = null;
  assert.equal(await branch(2, "greenplaza"), "greenplaza");
  assert.equal(capacity.CASHIERS_PER_STORE, 5);
});

test("All businesses require a mobile number and Instagram remains optional", async () => {
  const creates = [];
  const enrollments = [];
  let customerLookups = 0;
  const prisma = {
    cafe: { findUnique: async ({ where }) => ({
      id: where.slug, isActive: true, businessType: "OTHER",
      loyaltyMode: where.slug.startsWith("oja") ? "HYBRID" : "STAMPS",
    }) },
    customer: {
      findFirst: async () => { customerLookups++; return null; },
      create: async ({ data }) => { creates.push(data); return { id: "new", publicToken: "token" }; },
    },
    $transaction: async callback => callback(prisma),
  };
  const route = {};
  new Function("exports", "require", compileRoute("app/api/join/[slug]/route.ts"))(route, id => {
    if (id === "@/lib/prisma") return { prisma };
    if (id === "@/lib/public-api-security") return { applyPublicRateLimit: async () => null, publicApiRateLimiters: {} };
    if (id === "@/lib/pharmacy/wallet-enrollment") return { pharmacyWalletEnrollmentEnabled: () => false };
    if (id === "@/lib/hybrid/store") return { enabled: () => true, enroll: async (_, cafeId) => enrollments.push(cafeId) };
    if (id.startsWith("@/lib/pharmacy/")) {
      const exports = {};
      new Function("exports", "require", compileRoute(id.slice(2) + ".ts"))(exports, require);
      return exports;
    }
    if (id === "@/lib/business/jordan") return require("./load-business.cjs")("jordan");
    return require(id);
  });
  const join = (slug, fields) => route.POST(new NextRequest("https://example.com/api/join/" + slug, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "New Member", birthday: "2000-01-01",
      privacyAccepted: true, marketingConsent: true, ...fields }),
  }), { params: Promise.resolve({ slug }) });

  for (const slug of ["oja", "oja-demo"]) {
    const before = customerLookups;
    const missing = await join(slug, { instagram: "member" });
    assert.equal(missing.status, 400);
    assert.equal((await missing.json()).error, "Please enter your phone number.");
    assert.equal((await join(slug, { phone: "12345678901", instagram: "member" })).status, 400);
    assert.equal(customerLookups, before, "reject before looking up or creating customer");
    assert.equal((await join(slug, { phone: "01012345678" })).status, 201);
    assert.equal(creates.at(-1).instagram, null);
    assert.equal((await join(slug, { phone: "01012345679", instagram: "@Member" })).status, 201);
    assert.equal(creates.at(-1).instagram, "member");
  }
  assert.deepEqual(enrollments, ["oja", "oja", "oja-demo", "oja-demo"]);
  for (const slug of ["other","cut-n-shave","luxurious-phone"]) {
    assert.equal((await join(slug, {instagram:"member"})).status,400);
  }
  assert.equal((await join("luxurious-phone",{phone:"+962 71 225 8880"})).status,201);
  assert.equal(creates.at(-1).phone,"0712258880");
});
