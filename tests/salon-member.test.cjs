/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const updatedAt = new Date("2026-12-30T12:00:00Z");
const confirmation = { updatedAt: updatedAt.toISOString(), memberNumber: "M01" };

function fixture({ slug = "rony-el-soury", active = true, role = "CASHIER", assigned = "A", joined = "A", branches = ["A"] } = {}) {
  const writes = [];
  const tx = {
    $queryRaw: () => [{ storeLimit: 1 }],
    cafe: { findFirst: ({ where }) => {
      assert.deepEqual(where, { id: "salon", slug: { in: ["rony-el-soury", "point"] }, loyaltyMode: "POINTS", isActive: true });
      return active ? { slug, locations: branches.map(id => ({ id })) } : null;
    } },
    user: { findFirst: ({ where }) => {
      assert.equal(where.isEnabled, true);
      assert.equal(where.role, role);
      return { cashierLocationId: assigned };
    } },
    customer: {
      findFirst: ({ where }) => {
        assert.deepEqual(where, { id: "member", cafeId: "salon" });
        return { memberNumber: "M01", updatedAt, joinLocationId: joined };
      },
      deleteMany: ({ where }) => { writes.push(where); return { count: 1 }; },
    },
    pointsTransaction: { updateMany: query => writes.push(query) },
  };
  function load(name) {
    const exports = {};
    const source = ts.transpileModule(readFileSync("lib/business/" + name + ".ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function("exports", "require", source)(exports, id =>
      id === "@/lib/prisma" ? { prisma: { $transaction: run => run(tx) } } : load(id.slice(2)));
    return exports;
  }
  const { deleteSalonMember } = load("salon-member");
  return { writes, remove: (review = confirmation) => deleteSalonMember("salon", { id: "actor", role }, "member", review) };
}

test("salon deletion detaches only this member’s ledger, then deletes the reviewed version", async () => {
  for (const options of [{}, { joined: null }, { role: "CAFE_ADMIN", assigned: null }]) {
    const { writes, remove } = fixture(options);
    await remove();
    assert.deepEqual(writes, [
      { where: { cafeId: "salon", customerId: "member" }, data: { customerId: null } },
      { cafeId: "salon", id: "member", updatedAt },
    ]);
  }
});

test("cashier deletion rejects unavailable salons and unrelated or ambiguous branches", async () => {
  for (const options of [{ active: false }, { assigned: null }, { joined: "B" }, { joined: null, branches: ["A", "B"] }]) {
    const { writes, remove } = fixture(options);
    await assert.rejects(remove(), { status: 403 });
    assert.deepEqual(writes, []);
  }
});

test("stale or mismatched confirmation leaves both member and transactions intact", async () => {
  const { writes, remove } = fixture();
  await assert.rejects(remove({ ...confirmation, memberNumber: "M02" }), { status: 409 });
  await assert.rejects(remove({ ...confirmation, updatedAt: "2025-01-01T00:00:00Z" }), { status: 409 });
  assert.deepEqual(writes, []);
});

test("POINT admin and branch cashier can delete a confirmed member without retaining plate details", async () => {
  for (const role of ["CAFE_ADMIN", "CASHIER"]) {
    const { writes, remove } = fixture({ slug: "point", role });
    await remove();
    assert.deepEqual(writes, [
      { where: { cafeId: "salon", customerId: "member" }, data: { customerId: null, serviceDetails: null, receipt: null } },
      { cafeId: "salon", id: "member", updatedAt },
    ]);
  }
});

test("POINT cashier cannot delete another branch’s member or a stale profile", async () => {
  const other = fixture({ slug: "point", joined: "B" });
  await assert.rejects(other.remove(), { status: 403 });
  const stale = fixture({ slug: "point" });
  await assert.rejects(stale.remove({ ...confirmation, updatedAt: "2025-01-01T00:00:00Z" }), { status: 409 });
  assert.deepEqual([...other.writes, ...stale.writes], []);
});
