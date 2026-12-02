import { z } from "zod";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";

import { isStrongPassword, passwordRequirements } from "@/lib/auth/password-policy";
import { prisma } from "@/lib/prisma";
import { provisionStaff } from "@/lib/business/provision-staff";
import { StoreCapacityError } from "@/lib/business/store-capacity";
import { requireAuth } from "@/lib/require-auth";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function GET(request: NextRequest) {
  const authData = await requireAuth(request.headers);

  if (
    !authData ||
    authData.isSuperAdmin ||
    authData.isCashier ||
    !authData.cafeId
  ) {
    return json({ message: "Admin access required." }, 403);
  }

  const params = request.nextUrl.searchParams;
  const includeActivity = params.get("activity") === "1";

  const storeLocations = await prisma.cafeLocation.findMany({
    where: { cafeId: authData.cafeId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, archivedAt: true },
  });
  const locations = storeLocations.filter(location => !location.archivedAt).map(({ id, name }) => ({ id, name }));

  const users = await prisma.user.findMany({
    where: {
      role: { in: ["CAFE_ADMIN", "CASHIER"] },
      OR: [
        { cafeId: authData.cafeId },
        { cashierCafeId: authData.cafeId },
        { staffCafeId: authData.cafeId },
      ],
    },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isEnabled: true,
      createdAt: true,
      cashierLocationId: true,
      transactions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { createdAt: true },
      },
      _count: {
        select: { transactions: true },
      },
    },
  });

  const staff = users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    location: storeLocations.find(location => location.id === user.cashierLocationId) ?? null,
    isEnabled: user.isEnabled,
    createdAt: user.createdAt,
    lastActivityAt: user.transactions[0]?.createdAt ?? null,
    activityCount: user._count.transactions,
    isCurrentUser: user.id === authData.user.id,
  }));

  if (!includeActivity) {
    return json({ staff, locations, activity: [], activityLoaded: false });
  }

  const allowedLimits = new Set([25, 50, 100, 250, 500, 1000]);
  const requestedLimit = Number(params.get("limit") || "50");
  const limit = allowedLimits.has(requestedLimit)
    ? requestedLimit
    : 50;

  const staffId = params.get("staffId")?.trim() || "";
  const action = params.get("action")?.trim() || "";
  const dateRange = params.get("dateRange")?.trim() || "7D";
  const search = params.get("search")?.trim() || "";

  const createdAt =
    dateRange === "TODAY"
      ? { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      : dateRange === "30D"
        ? { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
        : dateRange === "ALL"
          ? undefined
          : { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) };

  const validAction =
    action === "ADD" ||
    action === "REDEEM" ||
    action === "BIRTHDAY_REDEEM"
      ? action
      : undefined;

  const activity = await prisma.stampTransaction.findMany({
    where: {
      cafeId: authData.cafeId,
      userId: staffId && staffId !== "ALL"
        ? staffId
        : { not: null },
      ...(validAction ? { type: validAction } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(search
        ? {
            OR: [
              {
                user: {
                  is: {
                    name: {
                      contains: search,
                      mode: "insensitive",
                    },
                  },
                },
              },
              {
                user: {
                  is: {
                    email: {
                      contains: search,
                      mode: "insensitive",
                    },
                  },
                },
              },
              {
                customer: {
                  is: {
                    name: {
                      contains: search,
                      mode: "insensitive",
                    },
                  },
                },
              },
              {
                customer: {
                  is: {
                    memberNumber: {
                      contains: search,
                      mode: "insensitive",
                    },
                  },
                },
              },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      type: true,
      description: true,
      purchaseAmount: true,
      createdAt: true,
      location: { select: { name: true } },
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
        },
      },
      customer: {
        select: {
          id: true,
          name: true,
          memberNumber: true,
        },
      },
    },
  });

  return json({
    staff,
    locations,
    activity,
    activityLoaded: true,
    activityLimit: limit,
  });
}

export async function POST(request: NextRequest) {
  const authData = await requireAuth(request.headers);

  if (
    !authData ||
    authData.isSuperAdmin ||
    authData.isCashier ||
    !authData.cafeId
  ) {
    return json({ message: "Admin access required." }, 403);
  }

  try {
    const body = (await request.json()) as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      locationId?: unknown;
    };

    const name =
      typeof body.name === "string" ? body.name.trim() : "";
    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";
    const password =
      typeof body.password === "string" ? body.password : "";

    if (!name || name.length > 80) {
      return json({ message: "Enter a valid cashier name." }, 400);
    }

    if (email.length > 320 || !z.email().safeParse(email).success) {
      return json({ message: "Enter a valid cashier email." }, 400);
    }

    if (!isStrongPassword(password)) {
      return json(
        {
          message: passwordRequirements,
        },
        400,
      );
    }

    const locationId = typeof body.locationId === "string" ? body.locationId : "";

    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      return json(
        { message: "An account already exists with this email." },
        409,
      );
    }

    const user = await provisionStaff({ cafeId: authData.cafeId, name, email, password, role: "CASHIER", locationId });

    return json({ user }, 201);
  } catch (error) {
    if (error instanceof StoreCapacityError) return json({ message: error.message }, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return json({ message: "An account already exists with this email." }, 409);
    }
    console.error("Create cashier error:", error);
    return json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Failed to create cashier.",
      },
      500,
    );
  }
}
