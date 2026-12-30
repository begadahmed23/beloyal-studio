// No network, database, or real accounts. Run before building the app.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const read = path => readFileSync(path, "utf8");
let user;
const mocks = {
  "@/lib/auth": { auth: { api: { getSession: async () => ({ user: { id: user.id } }) } } },
  "@/lib/prisma": { prisma: { user: { findUnique: async ({ where, select }) => {
    assert.equal(where.id, user.id);
    return Object.fromEntries(Object.entries(user).filter(([key]) => select[key]));
  } } } },
  "@/lib/business/terminology": { getRewardName: () => "Gift" },
  "@/lib/business/dashboard-palette": { dashboardPaletteSelect: {} },
};
function isolated(path) {
  const { outputText } = ts.transpileModule(read(path), {
    fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, name => {
    assert.ok(Object.hasOwn(mocks, name), "Missing test double for " + name);
    return mocks[name];
  });
  return exports;
}
const { requireAuth } = isolated("lib/require-auth.ts");
const { assignedReceptionist } = isolated("lib/hybrid/reception-access.ts");
const { businessCashiers } = isolated("lib/business/store-capacity.ts");
function matches(row, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === "OR") return value.some(option => matches(row, option));
    if (value && typeof value === "object") return !!row[key] && matches(row[key], value);
    return row[key] === value;
  });
}
async function run() {
  for (const [slug, loyaltyMode] of [["firey-nash", "POINTS"], ["goumeal", "STAMPS"], ["oja", "HYBRID"], ["new-store", "STAMPS"]]) {
    const cafe = { id: slug, slug, loyaltyMode };
    const branch = { cafeId: slug, archivedAt: null };
    const base = { id: "staff", isEnabled: true, role: "CASHIER", cashierLocationId: "branch",
      cashierLocation: branch, cafeId: null, staffCafeId: null, cashierCafeId: null };
    for (const assignment of [
      { staffCafeId: slug, staffCafe: cafe },
      { cashierCafeId: slug, cashierCafe: cafe },
      { staffCafeId: slug, staffCafe: cafe, cashierCafeId: "other", cashierCafe: { id: "other" } },
    ]) {
      user = { ...base, ...assignment };
      const session = await requireAuth(new Headers());
      assert.equal(session?.cafeId, slug);
      assert.equal(session.isCashier, true);
      assert.equal(session.cafe.loyaltyMode, loyaltyMode);
      assert.equal(session.user.cashierLocationId, "branch");
      const filter = assignedReceptionist(user.id, slug, "branch");
      for (const where of [filter, businessCashiers(slug)]) {
        assert.ok(matches(user, where), slug + " cashier rejected");
        assert.ok(!matches({ ...user, staffCafeId: "other", cashierCafeId: slug }, where));
      }
      for (const patch of [{ isEnabled: false }, { role: "CAFE_ADMIN" }, { cashierLocationId: "wrong" },
        { cashierLocation: { ...branch, archivedAt: new Date() } }, { cashierLocation: { ...branch, cafeId: "other" } }])
        assert.ok(!matches({ ...user, ...patch }, filter));
      user = { ...user, isEnabled: false };
      assert.equal(await requireAuth(new Headers()), null);
    }
    user = { ...base, role: "CAFE_ADMIN", cafeId: slug, cafe };
    const owner = await requireAuth(new Headers());
    assert.equal(owner?.cafeId, slug);
    assert.equal(owner.isCashier, false);
  }
  const shared = ["app/api/customers/route.ts", "app/api/hybrid/route.ts", "lib/hybrid/store.ts"];
  for (const path of shared) assert.match(read(path), /\bassignedReceptionist\s*\(/, path);
  assert.match(read("lib/business/points-ledger.ts"), /\bbusinessCashiers\s*\(/);
  const stampRoutes = ["app/api/customers/stamp/route.ts", "app/api/customers/redeem/route.ts"];
  for (const path of stampRoutes) assert.match(read(path), /\brequireActiveCafe\s*\(/, path);
  for (const path of [...shared, ...stampRoutes, "app/api/loyalty/points/route.ts", "lib/business/points-ledger.ts"]) {
    const source = read(path).replace(/user\.staffCafeId\s*\?\?\s*user\.cashierCafeId/g, "effectiveCafe");
    assert.doesNotMatch(source, /\bcashierCafeId\b/, path + " must use the shared assignment policy");
  }
  console.log("Cashier access checks passed for points, stamps and hybrid.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });

// Tailwind emits hover:bg-secondary after hover:bg-primary/90. Combining them
// makes white labels disappear against the salon's near-white raised surface.
for (const [file, base, primary] of [
  ["customers/PointsMemberDirectory", "actionBase", "primaryAction"],
  ["customers/PointsMemberProfile", "actionBase", null],
  ["dashboard/PointsDashboard", "buttonBase", "primary"],
]) {
  const source = read("components/" + file + ".tsx");
  const shared = source.split("\n").find(line => line.startsWith("const " + base + " = "));
  assert.ok(shared && !shared.includes("hover:bg-"), file + " must keep hover colors out of shared button styles");
  const filled = source.split("\n").filter(line => line.includes("bg-primary text-primary-foreground"));
  assert.ok(filled.length && filled.every(line => line.includes("${" + base + "}") && !line.includes("hover:bg-secondary")),
    file + " must not inherit the secondary hover background on primary actions");
  if (primary === "primaryAction") assert.ok(source.includes("salon ? primaryAction : action"), "Salon checkout needs the filled action");
}
