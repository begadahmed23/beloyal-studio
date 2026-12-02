import { z } from "zod";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";

import { isStrongPassword, passwordRequirements } from "@/lib/auth/password-policy";
import { prisma } from "@/lib/prisma";
import { provisionStaff } from "@/lib/business/provision-staff";
import { StoreCapacityError } from "@/lib/business/store-capacity";
import { requireSuperAdmin } from "@/lib/require-super-admin";

type Context = {
  params: Promise<{ cafeId: string }>;
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function GET(
  request: NextRequest,
  { params }: Context,
) {
  const admin = await requireSuperAdmin(request.headers);

  if (!admin) {
    return json({ message: "Forbidden." }, 403);
  }

  const { cafeId } = await params;

  const cafe = await prisma.cafe.findUnique({
    where: { id: cafeId },
    select: { id: true, name: true },
  });

  if (!cafe) {
    return json({ message: "Business not found." }, 404);
  }

  const query = request.nextUrl.searchParams;
  const includeActivity = query.get("activity") === "1";
  const locations = await prisma.cafeLocation.findMany({
    where: { cafeId, archivedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  const users = await prisma.user.findMany({
    where: {
      role: { in: ["CAFE_ADMIN", "CASHIER"] },
      OR: [
        { cafeId },
        { cashierCafeId: cafeId },
        { staffCafeId: cafeId },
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
      cashierLocation: { select: { id: true, name: true } },
      transactions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { createdAt: true },
      },
      _count: { select: { transactions: true } },
    },
  });

  const staff = users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isEnabled: user.isEnabled,
    createdAt: user.createdAt,
    location: user.cashierLocation,
    lastActivityAt: user.transactions[0]?.createdAt ?? null,
    activityCount: user._count.transactions,
    isCurrentUser: false,
  }));

  if (!includeActivity) {
    return json({
      business: cafe,
      staff,
      locations,
      activity: [],
      activityLoaded: false,
    });
  }

  const allowedLimits = new Set([25, 50, 100, 250, 500, 1000]);
  const requestedLimit = Number(query.get("limit") || "50");
  const limit = allowedLimits.has(requestedLimit)
    ? requestedLimit
    : 50;

  const staffId = query.get("staffId")?.trim() || "";
  const action = query.get("action")?.trim() || "";
  const dateRange = query.get("dateRange")?.trim() || "7D";
  const search = query.get("search")?.trim() || "";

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
      cafeId,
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
    business: cafe,
    staff,
    locations,
    activity,
    activityLoaded: true,
    activityLimit: limit,
  });
}

export async function POST(
  request: NextRequest,
  { params }: Context,
) {
  const admin = await requireSuperAdmin(request.headers);

  if (!admin) {
    return json({ message: "Forbidden." }, 403);
  }

  const { cafeId } = await params;

  try {
    const body = (await request.json()) as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      role?: unknown;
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
    const role =
      body.role === "CAFE_ADMIN" || body.role === "CASHIER"
        ? body.role
        : null;

    if (!name || name.length > 80) {
      return json({ message: "Enter a valid account name." }, 400);
    }

    if (email.length > 320 || !z.email().safeParse(email).success) {
      return json({ message: "Enter a valid email." }, 400);
    }

    if (!role) {
      return json({ message: "Select Admin or Cashier." }, 400);
    }

    if (!isStrongPassword(password)) {
      return json(
        {
          message: passwordRequirements,
        },
        400,
      );
    }

    const [cafe, existing] = await Promise.all([
      prisma.cafe.findUnique({
        where: { id: cafeId },
        select: { id: true },
      }),
      prisma.user.findUnique({
        where: { email },
        select: { id: true },
      }),
    ]);

    if (!cafe) {
      return json({ message: "Business not found." }, 404);
    }

    if (existing) {
      return json(
        { message: "An account already exists with this email." },
        409,
      );
    }

    const locationId = typeof body.locationId === "string" ? body.locationId : "";
    const user = await provisionStaff({ cafeId, name, email, password, role, locationId });

    return json({ user }, 201);
  } catch (error) {
    if (error instanceof StoreCapacityError) return json({ message: error.message }, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return json({ message: "An account already exists with this email." }, 409);
    }
    console.error("Studio create staff error:", error);
    return json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Failed to create account.",
      },
      500,
    );
  }
}
