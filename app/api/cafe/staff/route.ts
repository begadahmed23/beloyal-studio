import { phoneSearch } from "@/lib/business/phone-digits";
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

  const points = authData.cafe?.loyaltyMode === "POINTS";
  const cafeId = authData.cafeId;
  const branch = params.get("branch")?.trim() || "ALL";
  const storeLocations = await prisma.cafeLocation.findMany({
    where: { cafeId: authData.cafeId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, archivedAt: true },
  });
  const locations = storeLocations.filter(location => !location.archivedAt).map(({ id, name }) => ({ id, name }));

  const activityLocations = storeLocations.map(({ id, name, archivedAt }) => ({
    id, name: archivedAt ? name + " (archived)" : name,
  }));
  if (branch !== "ALL" && !storeLocations.some(location => location.id === branch)) {
    return json({ message: "Unknown branch." }, 400);
  }
  const scope = { cafeId, ...(branch !== "ALL" && { locationId: branch }) };
  const stampScope = { cafeId, ...(points && { type: "BIRTHDAY_REDEEM" as const }) };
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
        where: stampScope,
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { createdAt: true },
      },
      _count: {
        select: { transactions: { where: stampScope } },
      },
    },
  });

  // Points are stored separately from birthday redemptions. Count both before limiting the feed.
  const totals = points ? await prisma.pointsTransaction.groupBy({
    by: ["actorId"], where: { cafeId }, _max: { createdAt: true }, _count: { _all: true },
  }) : [];
  const byActor = new Map(totals.map(row => [row.actorId, row]));
  const staff = users.map((user) => {
    const stats = byActor.get(user.id);
    const lastStamp = user.transactions[0]?.createdAt;
    const lastPoints = stats?._max.createdAt;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      location: storeLocations.find(location => location.id === user.cashierLocationId) ?? null,
      isEnabled: user.isEnabled,
      createdAt: user.createdAt,
      lastActivityAt: lastPoints && (!lastStamp || lastPoints > lastStamp) ? lastPoints : lastStamp ?? null,
      activityCount: user._count.transactions + (stats?._count._all ?? 0),
      isCurrentUser: user.id === authData.user.id,
    };
  });

  if (!includeActivity) {
    return json({ staff, locations, activityLocations, activity: [], activityLoaded: false });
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

  const kind = action === "PURCHASE" || action === "REDEMPTION" || action === "REFUND" || action === "REFERRAL" ? action : undefined;
  const allActions = !action || action === "ALL";
  if (!allActions && !(points ? kind || action === "BIRTHDAY_REDEEM" : validAction)) {
    return json({ message: "Unknown action." }, 400);
  }
  const phone = phoneSearch(search);
  const matchingActors = search ? users.filter(u =>
    [u.name, u.email].some(value => value.toLowerCase().includes(search.toLowerCase()))
  ).map(u => u.id) : [];
  const pointRows = points && (allActions || kind) ? await prisma.pointsTransaction.findMany({
    where: {
      ...scope, createdAt, kind,
      ...(staffId && staffId !== "ALL" && { actorId: staffId }),
      ...(search && { OR: [
        { actorId: { in: matchingActors } },
        { actorName: { contains: search, mode: "insensitive" } },
        { rewardName: { contains: search, mode: "insensitive" } },
        ...(phone.length >= 3 ? [{ customer: { phone: { contains: phone } } }] : []),
        { customer: { name: { contains: search, mode: "insensitive" } } },
        { customer: { memberNumber: { contains: search, mode: "insensitive" } } },
      ] }),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit,
    select: {
      id: true, createdAt: true, kind: true, actorId: true, actorName: true,
      delta: true, balanceAfter: true, amount: true, rewardName: true, reason: true,
      location: { select: { name: true } },
      customer: { select: { id: true, name: true, memberNumber: true } },
    },
  }) : [];
  const stamps = kind ? [] : await prisma.stampTransaction.findMany({
    where: {
      ...stampScope, ...scope,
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

  const activity = [...stamps, ...pointRows.map(row => ({
    id: row.id, createdAt: row.createdAt, type: row.kind,
    customer: row.customer, location: row.location, user: { id: row.actorId, name: row.actorName },
    purchaseAmount: row.amount, delta: row.delta, balanceAfter: row.balanceAfter,
    description: row.rewardName ?? row.reason,
  }))].sort((a,b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);
  return json({
    staff,
    locations,
    activityLocations,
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
