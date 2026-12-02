import { NextRequest, NextResponse } from "next/server";
import { resetCredentialPassword } from "@/lib/auth/credentials";
import { isStrongPassword, passwordRequirements } from "@/lib/auth/password-policy";

import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/require-super-admin";
import { getCashierLocation, StoreCapacityError, withStoreCapacity } from "@/lib/business/store-capacity";

type Context = {
  params: Promise<{ cafeId: string; userId: string }>;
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
  const admin = await requireSuperAdmin(request.headers);

  if (!admin) {
    return json({ message: "Forbidden." }, 403);
  }

  const { cafeId, userId } = await params;

  try {
    const body = (await request.json()) as {
      isEnabled?: unknown;
      role?: unknown;
      newPassword?: unknown;
      confirmPassword?: unknown;
    };

    const target = await prisma.user.findFirst({
      where: {
        id: userId,
        role: { in: ["CAFE_ADMIN", "CASHIER"] },
        OR: [
          { cafeId },
          { cashierCafeId: cafeId },
          { staffCafeId: cafeId },
        ],
      },
      select: { id: true },
    });

    if (!target) {
      return json({ message: "Account not found." }, 404);
    }

    const data: {
      isEnabled?: boolean;
      role?: "CAFE_ADMIN" | "CASHIER";
    } = {};

    const wantsPasswordReset =
      "newPassword" in body || "confirmPassword" in body;

    if (wantsPasswordReset) {
      const newPassword =
        typeof body.newPassword === "string"
          ? body.newPassword
          : "";
      const confirmPassword =
        typeof body.confirmPassword === "string"
          ? body.confirmPassword
          : "";

      if (!isStrongPassword(newPassword)) {
        return json({ message: passwordRequirements }, 400);
      }

      if (newPassword !== confirmPassword) {
        return json({ message: "The passwords do not match." }, 400);
      }

      await resetCredentialPassword(target.id, newPassword);
    }

    if ("isEnabled" in body) {
      if (typeof body.isEnabled !== "boolean") {
        return json({ message: "isEnabled must be true or false." }, 400);
      }
      data.isEnabled = body.isEnabled;
    }

    if ("role" in body) {
      if (body.role !== "CAFE_ADMIN" && body.role !== "CASHIER") {
        return json({ message: "Invalid role." }, 400);
      }
      data.role = body.role;
    }

    if (Object.keys(data).length === 0 && !wantsPasswordReset) {
      return json({ message: "No account changes supplied." }, 400);
    }

    const staffFields = { id: true, name: true, email: true, role: true, isEnabled: true } as const;
    const user =
      Object.keys(data).length > 0
        ? await withStoreCapacity(cafeId, async (tx, limit) => {
            const current = await tx.user.findUniqueOrThrow({
              where: { id: target.id }, select: { role: true, isEnabled: true, cashierLocationId: true },
            });
            const enablingCashier = (data.role ?? current.role) === "CASHIER" &&
              (data.isEnabled ?? current.isEnabled) && (current.role !== "CASHIER" || !current.isEnabled);
            const cashierLocationId = enablingCashier
              ? await getCashierLocation(tx, cafeId, limit, current.cashierLocationId ?? "", false)
              : undefined;
            return tx.user.update({
              where: { id: target.id }, data: { ...data, cashierLocationId }, select: staffFields,
            });
          })
        : await prisma.user.findUniqueOrThrow({ where: { id: target.id }, select: staffFields });

    if (data.isEnabled === false) {
      await prisma.session.deleteMany({
        where: { userId: target.id },
      });
    }

    return json({
      user,
      message: wantsPasswordReset
        ? "Password changed and existing sessions revoked."
        : "Account updated.",
    });
  } catch (error) {
    if (error instanceof StoreCapacityError) return json({ message: error.message }, error.status);
    console.error("Studio update staff error:", error);
    return json({ message: "Failed to update account." }, 500);
  }
}
