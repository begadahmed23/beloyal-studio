import { NextRequest, NextResponse } from "next/server";

import { randomUUID } from "node:crypto";
import { businessCashiers, getCashierLocation, StoreCapacityError, withStoreCapacity } from "@/lib/business/store-capacity";
import { requireAuth } from "@/lib/require-auth";

type Context = {
  params: Promise<{ userId: string }>;
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: Context,
) {
  if (request.headers.get("origin") !== request.nextUrl.origin) return json({ message: "Invalid request origin." }, 403);
  const authData = await requireAuth(request.headers);

  if (
    !authData ||
    authData.isSuperAdmin ||
    authData.isCashier ||
    !authData.cafeId
  ) {
    return json({ message: "Admin access required." }, 403);
  }

  const { userId } = await params;

  try {
    const body = (await request.json()) as {
      isEnabled?: unknown;
    };

    if (typeof body.isEnabled !== "boolean") {
      return json({ message: "isEnabled must be true or false." }, 400);
    }

    const toggleEnabled = body.isEnabled;
    const cafeId = authData.cafeId;
    const user = await withStoreCapacity(cafeId, async (tx, limit) => {
      const target = await tx.user.findFirst({
      where: {
        id: userId,
        ...businessCashiers(cafeId),
      },
      select: { id: true, isEnabled: true, cashierLocationId: true },
    });

    if (!target) {
      throw new StoreCapacityError("Cashier account not found.", 404);
    }

    const cashierLocationId = toggleEnabled && !target.isEnabled
      ? await getCashierLocation(tx, cafeId, limit, target.cashierLocationId ?? "", false)
      : undefined;
    if (!toggleEnabled) await tx.session.deleteMany({ where: { userId: target.id } });
    return tx.user.update({
      where: { id: target.id },
      data: { isEnabled: toggleEnabled, cashierLocationId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isEnabled: true,
      },
    });

    });
    return json({ user });
  } catch (error) {
    if (error instanceof StoreCapacityError) return json({ message: error.message }, error.status);
    console.error("Update cashier error:", error);
    return json({ message: "Failed to update cashier account." }, 500);
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  if (request.headers.get("origin") !== request.nextUrl.origin) return json({ message: "Invalid request origin." }, 403);
  const auth = await requireAuth(request.headers);
  const { userId } = await params;
  if (!auth?.cafeId || auth.user.role !== "CAFE_ADMIN" || userId === auth.user.id) {
    return json({ message: "Business admin required." }, 403);
  }
  const cafeId = auth.cafeId;
  try {
    await withStoreCapacity(cafeId, async tx => {
      const owner = await tx.user.findFirst({ where: { id: auth.user.id, role: "CAFE_ADMIN", isEnabled: true,
        OR: [{ staffCafeId: cafeId }, { staffCafeId: null, cafeId }] }, select: { id: true } });
      if (!owner) throw new StoreCapacityError("Business admin required.", 403);
      const target = await tx.user.findFirst({
        where: { id: userId, ...businessCashiers(cafeId) },
        select: { id: true, staffCafeId: true, cashierCafeId: true, cafeId: true, _count: { select: { transactions: true } } },
      });
      if (!target || [target.staffCafeId, target.cashierCafeId, target.cafeId].some(id => id && id !== cafeId)) {
        throw new StoreCapacityError("Cashier account not found.", 404);
      }
      if (!target._count.transactions) {
        // Sessions and credentials cascade. Points transactions keep the cashier name.
        await tx.user.delete({ where: { id: userId } });
      } else {
        // Stamp and birthday records need a stable attribution row. Remove all login and membership data.
        await tx.session.deleteMany({ where: { userId } });
        await tx.account.deleteMany({ where: { userId } });
        await tx.user.update({ where: { id: userId }, data: {
          isEnabled: false, staffCafeId: null, cashierCafeId: null, cashierLocationId: null, cafeId: null,
          email: `deleted-${randomUUID()}@invalid.example`, emailVerified: false, image: null,
        } });
      }
    });
    return json({ deleted: true });
  } catch (error) {
    if (error instanceof StoreCapacityError) return json({ message: error.message }, error.status);
    return json({ message: "Could not delete cashier." }, 500);
  }
}
