// Run against a local disposable database after prisma db push.
const assert = require("node:assert/strict");
const { PrismaClient } = require("@prisma/client");
const { NextRequest } = require("next/server");
const ts = require("typescript");
const fs = require("node:fs");
const load = require("./load-business.cjs");
const { randomUUID } = require("node:crypto");
assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
const prisma = new PrismaClient();
let authData;
function route(action) {
  const exports = {};
  const code = ts.transpileModule(
    fs.readFileSync("app/api/customers/" + action + "/route.ts", "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    },
  ).outputText;
  new Function("exports", "require", code)(exports, (id) => {
    if (id === "@/lib/prisma") return { prisma };
    if (id === "@/lib/require-active-cafe")
      return { requireActiveCafe: async () => ({ allowed: true, authData }) };
    if (id === "@/lib/wallet/updates") return { scheduleWalletUpdate() {} };
    if (id.startsWith("@/lib/business/")) return load(id.split("/").pop());
    if (id.startsWith("@/lib/pharmacy/"))
      return {
        pharmacyVisitInput: require("zod").z.never(),
        PharmacyError: Error,
      };
    return require(id);
  });
  return (body) =>
    exports.POST(
      new NextRequest("https://example.test/api/customers/" + action, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
}
async function run() {
  const cafe = await prisma.cafe.create({
    data: {
      slug: randomUUID(),
      name: "test",
      businessType: "BARBERSHOP",
      rewardTarget: 11,
      milestoneAt: 5,
      milestoneLabel: "20%",
      milestoneReward: "20% discount",
    },
  });
  const cafeId = cafe.id;
  const user = await prisma.user.create({
    data: {
      id: randomUUID(),
      name: "test",
      email: randomUUID() + "@example.test",
      cafeId,
    },
  });
  const { id } = await prisma.customer.create({
    data: {
      cafeId,
      name: "test",
      memberNumber: "1",
      publicToken: randomUUID(),
      birthday: new Date("2000-01-01"),
    },
  });
  authData = { cafe, cafeId, user, isCashier: false };
  const stamp = route("stamp"),
    redeem = route("redeem");
  const check = () => prisma.customer.findUniqueOrThrow({ where: { id } });
  const middle = () => redeem({ id, milestone: true });
  for (let i = 1; i <= 10; i++) {
    const result = await stamp({ id, purchaseAmount: 15 });
    assert.equal(result.status, 200, await result.text());
    assert.equal(Boolean((await check()).rewardEarnedAt), i === 10);
    if (i === 4) assert.equal((await middle()).status, 409);
    if (i === 5) {
      authData.cafeId = randomUUID();
      assert.equal((await middle()).status, 409);
      authData.cafeId = cafeId;
      assert.deepEqual(
        (await Promise.all([middle(), middle()])).map((r) => r.status).sort(),
        [200, 409],
      );
      assert.equal((await check()).stamps, 5);
      assert.equal((await check()).milestoneUsed, true);
    }
    if (i === 9) assert.notEqual((await redeem({ id })).status, 200);
  }
  assert.equal((await middle()).status, 409);
  assert.equal((await redeem({ id })).status, 200);
  const fresh = await check();
  assert.equal(fresh.stamps, 0);
  assert.equal(fresh.milestoneUsed, false);
  assert.equal(
    await prisma.stampTransaction.count({
      where: { customerId: id, type: "MILESTONE_REDEEM" },
    }),
    1,
  );
  assert.equal(
    await prisma.stampTransaction.count({
      where: { customerId: id, type: "ADD" },
    }),
    10,
  );
  console.log(
    "PASS: paid stamps 1–10, tenant isolation, concurrency, final redemption and reset",
  );
}
run().finally(() => prisma.$disconnect());
