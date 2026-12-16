import { prisma } from "../lib/prisma";
import { oja, command, type Command } from "../lib/hybrid/rules";
import { record, readMember } from "../lib/hybrid/store";
import { newCredentialAccount } from "../lib/auth/credentials";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
async function main() {
  const url = new URL(process.env.DATABASE_URL!),
    password = process.env.HYBRID_DEMO_PASSWORD;
  assert(
    url.hostname === "127.0.0.1" &&
      url.port === "54892" &&
      url.username === "oja" &&
      password &&
      password.length >= 16 &&
      !process.env.VERCEL,
  );
  assert.equal(
    await prisma.cafe.count(),
    0,
    "Use an empty, isolated review database",
  );
  const cafe = await prisma.cafe.create({
    data: {
      name: "OJA Pilates",
      slug: "oja-demo",
      loyaltyMode: "HYBRID",
      businessType: "PILATES",
      hybrid: { create: { rules: oja } },
      logoUrl: oja.standard.logo,
      theme: "MODERN_MINIMAL",
      rewardTarget: 10,
      primaryColor: oja.standard.ink,
      backgroundColor: oja.standard.paper,
      secondaryColor: oja.standard.accent,
      trialEndsAt: new Date(Date.now() + 864000000),
      locations: { create: { name: "Demo studio" } },
    },
    include: { locations: true },
  });
  const branch = cafe.locations[0].id;
  for (const role of ["CAFE_ADMIN", "CASHIER", "SUPER_ADMIN"] as const) {
    const id = randomUUID();
    await prisma.user.create({
      data: {
        id,
        name: "Review " + role,
        email: role.toLowerCase() + "@example.test",
        role,
        ...(role === "CAFE_ADMIN"
          ? { cafeId: cafe.id }
          : role === "CASHIER"
            ? { cashierCafeId: cafe.id, cashierLocationId: branch }
            : {}),
        accounts: { create: await newCredentialAccount(id, password) },
      },
    });
  }
  const other = await prisma.cafe.create({
    data: {
      name: "Control",
      slug: "control-demo",
      customers: {
        create: {
          name: "Control",
          memberNumber: "BL-FFFFFFFF",
          publicToken: randomBytes(24).toString("hex"),
          birthday: new Date("2000-01-01"),
        },
      },
    },
    include: { customers: true },
  });
  await assert.rejects(
    prisma.$transaction((tx) =>
      record(
        tx,
        cafe.id,
        other.customers[0].id,
        "Demo reception",
        branch,
        randomUUID(),
        command.parse({ kind: "join" }),
      ),
    ),
    { code: "P2025" },
  );
  assert.equal(await prisma.hybridEvent.count(), 0);
  const members = [];
  for (const [i, name] of [
    "Nour Hassan",
    "Laila Ali",
    "Salma Adel",
    "Mona Omar",
  ].entries()) {
    const u = await prisma.customer.create({
      data: {
        name,
        cafeId: cafe.id,
        memberNumber: "BL-0000000" + i,
        publicToken: randomBytes(24).toString("hex"),
        birthday: new Date("2000-01-01"),
      },
    });
    members.push(u.publicToken);
    const run = (
      op: Partial<Command>,
      key: string = randomUUID(),
      version?: number,
    ) =>
      prisma.$transaction((tx) =>
        record(
          tx,
          cafe.id,
          u.id,
          "Demo reception",
          branch,
          key,
          command.parse(op),
          version,
        ),
      );
    const send = async (op: Partial<Command>, key: string = randomUUID()) =>
      run(
        op,
        key,
        (
          await prisma.hybridConfig.findUniqueOrThrow({
            where: { cafeId: cafe.id },
          })
        ).version,
      );
    await send({ kind: "join" });
    if (!i)
      await assert.rejects(
        send({ kind: "refer", target: "BL-FFFFFFFF" }),
        /Invalid referral/,
      );
    if (!i || i === 2)
      for (let j = 0; j < (i ? 3 : 6); j++)
        await send({ kind: "single", price: 500, repeat: true });
    else {
      const target = randomUUID();
      await send({ kind: "purchase", index: i === 1 ? 3 : 2 }, target);
      const v = (
        await prisma.hybridConfig.findUniqueOrThrow({
          where: { cafeId: cafe.id },
        })
      ).version;
      const k = randomUUID(),
        op = { kind: "attend" as const, target };
      await Promise.all([run(op, k, v), run(op, k, v)]);
      await assert.rejects(
        run({ ...op, repeat: true }, k, v),
        /Key already used/,
      );
      assert.equal((await readMember(cafe.id, u.id)).m.visits.length, 1);
      const results = await Promise.allSettled([
        run({ ...op, repeat: true }, randomUUID(), v + 1),
        run({ ...op, repeat: true }, randomUUID(), v + 1),
      ]);
      assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
      assert.equal((await readMember(cafe.id, u.id)).m.visits.length, 2);
      if (i === 1) await send({ kind: "purchase", index: 4 });
    }
  }
  console.log(JSON.stringify({ id: cafe.id, members }));
}
main().finally(() => prisma.$disconnect());
