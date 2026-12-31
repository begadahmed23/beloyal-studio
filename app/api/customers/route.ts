import { isJordan, jordanPhone, validJordanPhone } from "@/lib/business/jordan";
import { assignedReceptionist } from "@/lib/hybrid/reception-access";
import { createWalletEnrollment, pharmacyWalletEnrollmentEnabled, walletPairingCodePattern } from "@/lib/pharmacy/wallet-enrollment";
import { pharmacyProcessingEnabled } from "@/lib/pharmacy/config";
import { auditStaffConsent, staffConsentFields, staffConsentInput } from "@/lib/pharmacy/record-consent";
import { PharmacyError } from "@/lib/pharmacy/medications";
import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireActiveCafe } from "@/lib/require-active-cafe";

const MAX_REQUEST_BODY_BYTES = 2_000;
const MAX_SEARCH_LENGTH = 100;
const MAX_CUSTOMERS_PER_REQUEST = 500;

const createCustomerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Customer name is required.")
      .max(
        100,
        "Customer name must be 100 characters or fewer.",
      ),
    phone: z.string().optional(),
    instagram: z.string().optional(),
    hybridLocationId: z.string().min(1).max(40).regex(/^[a-z0-9]+$/).optional(),
    referral: z.string().regex(/^(?:BL-[A-F0-9]{8}|01\d{9})$/).optional(),
    birthday: z.string(),
    privacyAccepted: z.literal(true, { error: "The customer must agree to the terms and privacy policy." }),
    marketingConsent: z.literal(true, { error: "The customer must agree to offers and notifications." }),
    pharmacyConsent: staffConsentInput.optional(),
    walletPairingCode: z.string().regex(walletPairingCodePattern).optional(),
  })
  .strict();

function jsonResponse(
  data: unknown,
  status = 200,
) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control":
        "private, no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function cleanPhone(value: unknown) {
  return typeof value === "string"
    ? value.replace(/\D/g, "")
    : "";
}

function cleanInstagram(value: unknown) {
  return typeof value === "string"
    ? value
        .trim()
        .replace(/^@+/, "")
        .toLowerCase()
    : "";
}

function parseBirthday(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const cleanValue = value.trim();

  const europeanMatch = cleanValue.match(
    /^(\d{2})\/(\d{2})\/(\d{4})$/,
  );

  const isoMatch = cleanValue.match(
    /^(\d{4})-(\d{2})-(\d{2})$/,
  );

  const day = europeanMatch
    ? Number(europeanMatch[1])
    : isoMatch
      ? Number(isoMatch[3])
      : 0;

  const month = europeanMatch
    ? Number(europeanMatch[2])
    : isoMatch
      ? Number(isoMatch[2])
      : 0;

  const year = europeanMatch
    ? Number(europeanMatch[3])
    : isoMatch
      ? Number(isoMatch[1])
      : 0;

  if (!day || !month || !year) {
    return null;
  }

  const date = new Date(
    Date.UTC(year, month - 1, day),
  );

  const isRealDate =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;

  if (!isRealDate) {
    return null;
  }

  const now = new Date();

  const currentDate = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    ),
  );

  const earliestAllowedBirthday =
    new Date(
      Date.UTC(
        now.getUTCFullYear() - 120,
        0,
        1,
      ),
    );

  if (
    date > currentDate ||
    date < earliestAllowedBirthday
  ) {
    return null;
  }

  return date;
}

function generateMemberNumber() {
  const randomPart = randomBytes(4)
    .toString("hex")
    .toUpperCase();

  return `BL-${randomPart}`;
}

function isUniqueConstraintError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof
      Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

function uniqueErrorFields(error: unknown) {
  if (!isUniqueConstraintError(error)) {
    return [];
  }

  const target = error.meta?.target;

  if (Array.isArray(target)) {
    return target.map(String);
  }

  if (typeof target === "string") {
    return [target];
  }

  return [];
}

async function readRequestBody(
  request: NextRequest,
) {
  const contentType =
    request.headers.get("content-type");

  if (
    !contentType ||
    !contentType
      .toLowerCase()
      .includes("application/json")
  ) {
    return {
      error: jsonResponse(
        {
          message:
            "Content-Type must be application/json.",
        },
        415,
      ),
    };
  }

  const contentLength =
    request.headers.get("content-length");

  if (contentLength !== null) {
    const declaredLength =
      Number(contentLength);

    if (
      Number.isFinite(declaredLength) &&
      declaredLength >
        MAX_REQUEST_BODY_BYTES
    ) {
      return {
        error: jsonResponse(
          {
            message:
              "Request body is too large.",
          },
          413,
        ),
      };
    }
  }

  const rawBody = await request.text();

  const bodySize =
    new TextEncoder().encode(
      rawBody,
    ).length;

  if (bodySize === 0) {
    return {
      error: jsonResponse(
        {
          message:
            "Request body is required.",
        },
        400,
      ),
    };
  }

  if (
    bodySize > MAX_REQUEST_BODY_BYTES
  ) {
    return {
      error: jsonResponse(
        {
          message:
            "Request body is too large.",
        },
        413,
      ),
    };
  }

  try {
    return {
      data: JSON.parse(
        rawBody,
      ) as unknown,
    };
  } catch {
    return {
      error: jsonResponse(
        {
          message:
            "Invalid JSON request.",
        },
        400,
      ),
    };
  }
}

export async function GET(
  request: NextRequest,
) {
  try {
    const access =
      await requireActiveCafe(
        request.headers,
      );

    if (!access.allowed) {
      return jsonResponse(
        {
          message: access.message,
        },
        access.status,
      );
    }

    if (access.authData.isCashier) {
      return jsonResponse(
        {
          message:
            "Customer data is only available to business administrators.",
        },
        403,
      );
    }

    const cafe =
      access.authData.cafe;

    if (!cafe) {
      return jsonResponse(
        {
          message:
            "Business account not found.",
        },
        404,
      );
    }

    const search =
      request.nextUrl.searchParams
        .get("search")
        ?.trim() ?? "";

    if (
      search.length >
      MAX_SEARCH_LENGTH
    ) {
      return jsonResponse(
        {
          message:
            "Search must be 100 characters or fewer.",
        },
        400,
      );
    }

    const cleanedSearchPhone =
      isJordan(cafe?.slug) ? jordanPhone(search) : cafe?.slug === "rony-el-soury" ? (await import("@/lib/business/phone-digits")).phoneSearch(search) : cleanPhone(search);

    const customers =
      await prisma.customer.findMany({
        where: {
          cafeId: cafe.id,

          ...(search
            ? {
                OR: [
                  {
                    name: {
                      contains:
                        search,
                      mode:
                        "insensitive" as const,
                    },
                  },

                  ...(cleanedSearchPhone
                    ? [
                        {
                          phone:
                            {
                              contains:
                                cleanedSearchPhone,
                            },
                        },
                      ]
                    : []),

                  {
                    instagram: {
                      contains:
                        search
                          .replace(/^@+/, "")
                          .toLowerCase(),
                      mode:
                        "insensitive" as const,
                    },
                  },

                  {
                    memberNumber: {
                      contains:
                        search,
                    },
                  },
                ],
              }
            : {}),
        },

        orderBy: {
          createdAt: "desc",
        },

        take:
          MAX_CUSTOMERS_PER_REQUEST,

        select: {
          id: true,
          memberNumber: true,
          joinLocation: { select: { name: true } },
          name: true,
          phone: true,
          instagram: true,
          birthday: true,
          milestoneUsed: true, stamps: true,
          publicToken: true,

          /*
           * Needed by MemberCard so an
           * already-earned reward stays
           * locked even if the café later
           * changes its reward target.
           */
          rewardEarnedAt: true,

          createdAt: true,
          updatedAt: true,

          transactions: {
            orderBy: {
              createdAt: "desc",
            },

            select: {
              type: true,
              createdAt: true,
            },
          },
        },
      });

    const result = customers.map(
      ({
        transactions,
        ...customer
      }) => {
        const lastStampedAt =
          transactions.find(
            (transaction) =>
              transaction.type ===
              "ADD",
          )?.createdAt ?? null;

        const activeStampDates:
          Date[] = [];

        for (
          const transaction of transactions
        ) {
          if (
            transaction.type ===
            "REDEEM"
          ) {
            break;
          }

          if (
            transaction.type ===
            "ADD"
          ) {
            activeStampDates.push(
              transaction.createdAt,
            );
          }
        }

        const stampDates =
          activeStampDates
            .slice(
              0,
              customer.stamps,
            )
            .reverse();

        return {
          ...customer,
          phone: customer.phone ?? "",
          instagram: customer.instagram ?? null,
          lastStampedAt,
          stampDates,
        };
      },
    );

    return jsonResponse(result);
  } catch (error) {
    console.error(
      "GET customers error:",
      error,
    );

    return jsonResponse(
      {
        message:
          "Failed to load customers.",
      },
      500,
    );
  }
}

export async function POST(
  request: NextRequest,
) {
  try {
    const access =
      await requireActiveCafe(
        request.headers,
      );

    if (!access.allowed) {
      return jsonResponse(
        {
          message: access.message,
        },
        access.status,
      );
    }

    if (
      !access.authData.cafeId
    ) {
      return jsonResponse(
        {
          message:
            "Business account required.",
        },
        403,
      );
    }

    const bodyResult =
      await readRequestBody(
        request,
      );

    if (bodyResult.error) {
      return bodyResult.error;
    }

    const validationResult =
      createCustomerSchema.safeParse(
        bodyResult.data,
      );

    if (
      !validationResult.success
    ) {
      return jsonResponse(
        {
          message:
            validationResult.error
              .issues[0]?.message ||
            "Invalid customer details.",
        },
        400,
      );
    }

    const { cafe, user, cafeId } = access.authData;
    if (request.headers.get("origin") !== request.nextUrl.origin) return jsonResponse({ message: "Invalid request origin." }, 403);
    const hybrid = cafe?.loyaltyMode === "HYBRID";
    const oja = hybrid && (cafe.slug === "oja" || cafe.slug === "oja-demo");
    const { hybridLocationId, referral } = validationResult.data;
    const salon = cafe?.slug === "rony-el-soury" && cafe.loyaltyMode === "POINTS";
    if ((hybrid && referral && !referral.startsWith("BL-")) || (!hybrid && (hybridLocationId || (!salon && referral)))) return jsonResponse({ message: "Invalid membership details." }, 400);
    if (hybrid && (user.role !== "CAFE_ADMIN" && (user.role !== "CASHIER" || !user.cashierLocationId || (user.staffCafeId ?? user.cashierCafeId) !== cafeId))) {
      return jsonResponse({ message: "Owner or assigned receptionist required." }, 403);
    }
    const hybridStore = hybrid ? await import("@/lib/hybrid/store") : null;
    if (hybridStore && !hybridStore.enabled(cafe.slug)) return jsonResponse({ message: "Hybrid enrollment is unavailable." }, 403);
    const point = cafe?.slug === "point" && cafe.loyaltyMode === "POINTS";
    const locations = hybrid || point ? await prisma.cafeLocation.findMany({
      where: { cafeId, archivedAt: null }, select: { id: true },
    }) : [];
    const joinLocationId = hybrid || point ? (user.role === "CASHIER" ? user.cashierLocationId : hybridLocationId || (locations.length === 1 ? locations[0].id : null)) : null;
    if ((hybrid || point) && ((user.role === "CASHIER" && hybridLocationId && hybridLocationId !== joinLocationId) ||
      (joinLocationId && !locations.some(location => location.id === joinLocationId)) ||
      (!joinLocationId && (user.role === "CASHIER" || locations.length > 1)))) {
      return jsonResponse({ message: "Select an active branch assigned to this business." }, 400);
    }

    const name =
      validationResult.data.name;

    const phone = isJordan(cafe?.slug) ? jordanPhone(validationResult.data.phone??"") : cleanPhone(
      validationResult.data.phone,
    );

    const instagram = cleanInstagram(
      validationResult.data.instagram,
    );

    const birthday =
      parseBirthday(
        validationResult.data
          .birthday,
      );

    if ((oja || salon) && !/^01\d{9}$/.test(phone)) return jsonResponse({ message: "Please enter a valid Egyptian 11-digit phone number." }, 400);

    if (!phone) {
      return jsonResponse(
        {
          message:
            "Please enter your phone number.",
        },
        400,
      );
    }

    if (phone && (isJordan(cafe?.slug) ? !validJordanPhone(phone) : phone.length !== 11)) {
      return jsonResponse(
        {
          message:
            isJordan(cafe?.slug) ? "Invalid Jordanian mobile number." : "Phone number must contain exactly 11 digits.",
        },
        400,
      );
    }

    if (
      instagram &&
      !/^[a-z0-9._]{1,30}$/.test(instagram)
    ) {
      return jsonResponse(
        {
          message:
            "Enter a valid Instagram username.",
        },
        400,
      );
    }

    if (!birthday) {
      return jsonResponse(
        {
          message:
            "Enter a valid birthday in dd/mm/yyyy format.",
        },
        400,
      );
    }

    const pharmacyConsentRequired = cafe?.businessType === "PHARMACY" && pharmacyProcessingEnabled(cafe.slug);
    if (pharmacyConsentRequired && (!validationResult.data.pharmacyConsent || validationResult.data.pharmacyConsent.wallet !== true)) {
      return jsonResponse({ message: "The customer must agree to medication tracking and Wallet notifications." }, 400);
    }
    const enrollWallet = user.role === "CAFE_ADMIN" && pharmacyWalletEnrollmentEnabled(cafe) &&
      request.headers.get("origin") === request.nextUrl.origin;
    const pairingCode = validationResult.data.walletPairingCode;
    if (pairingCode && !enrollWallet) return jsonResponse({ message: "Wallet pairing is unavailable." }, 403);
    const enrollment = enrollWallet ? createWalletEnrollment(pairingCode, !pairingCode) : null;
    const consent = validationResult.data.pharmacyConsent;
    let recordedConsent: ReturnType<typeof staffConsentFields> | undefined;
    if (consent) {
      const { cafe, user } = access.authData;
      if (user.role !== "CAFE_ADMIN" || cafe?.businessType !== "PHARMACY" ||
        !pharmacyProcessingEnabled(cafe.slug) || request.headers.get("origin") !== request.nextUrl.origin) {
        return jsonResponse({ message: "Only pharmacy administrators can record written consent." }, 403);
      }
      try { recordedConsent = staffConsentFields(birthday, consent.wallet); }
      catch (error) {
        if (error instanceof PharmacyError) return jsonResponse({ message: error.message }, error.status);
        throw error;
      }
    }

    const existingCustomer =
      await prisma.customer.findFirst({
        where: {
          cafeId,
          OR: [
            ...(phone ? [{ phone }] : []),
            ...(instagram ? [{ instagram }] : []),
          ],
        },
        select: {
          id: true,
          phone: true,
          instagram: true,
        },
      });

    if (existingCustomer) {
      const duplicateInstagram =
        Boolean(
          instagram &&
            existingCustomer.instagram === instagram,
        );

      return jsonResponse(
        {
          message: duplicateInstagram
            ? "A member with this Instagram username already exists."
            : "A member with this phone number already exists.",
        },
        409,
      );
    }

    /*
     * The database unique constraint
     * is the final protection.
     *
     * Retrying handles a rare
     * member-number collision safely.
     */
    for (
      let attempt = 0;
      attempt < 20;
      attempt += 1
    ) {
      try {
        const acceptedAt = new Date();
        const createCustomer = (db: Prisma.TransactionClient) => db.customer.create({
            data: {
              cafeId,
              ...((hybrid || point) && { joinLocationId }),

              memberNumber:
                generateMemberNumber(),

              publicToken:
                randomBytes(
                  24,
                ).toString("hex"),

              name,
              phone: phone || null,
              instagram: instagram || null,
              birthday,
              privacyAcceptedAt: acceptedAt,
              privacyVersion: "2026-11-18",
              marketingConsentAt: acceptedAt,
              ...recordedConsent,
              ...(enrollment && { pharmacyAppleReplacedAt: new Date(), pharmacyCustomerPass: { create: enrollment.pass } }),
            },

            select: {
              id: true,
              memberNumber: true,
              publicToken: true,
              name: true,
              phone: true,
              instagram: true,
              birthday: true,
              milestoneUsed: true, stamps: true,

              rewardEarnedAt:
                true,

              createdAt: true,
              updatedAt: true,
            },
          });
        const customer = hybridStore ? await prisma.$transaction(async tx => {
          if (user.role === "CASHIER") {
            const assigned = await tx.user.findFirst({
              where: assignedReceptionist(user.id, cafeId, joinLocationId),
              select: { id: true },
            });
            if (!assigned) throw new (await import("@/lib/hybrid/engine")).Conflict("Assigned receptionist required");
          }
          const created = await createCustomer(tx);
          await hybridStore.enroll(tx, cafeId, created.id, joinLocationId ?? "staff", referral, user.name + " · " + user.id);
          return created;
        }) : salon && referral ? await prisma.$transaction(async tx => {
          const created = await createCustomer(tx);
          const { registerInvitation } = await import("@/lib/business/salon-referrals");
          await registerInvitation(tx, cafeId, created.id, phone, referral);
          return created;
        }) : consent ? await prisma.$transaction(async tx => {
          const created = await createCustomer(tx);
          await auditStaffConsent(tx, cafeId, access.authData.user.id, created.id, consent.wallet);
          return created;
        }) : await createCustomer(prisma);

        const response = jsonResponse(
          {
            ...customer,
            ...(enrollment && { appleWalletPaired: Boolean(pairingCode), appleWalletAvailable: !pairingCode, ...(!pairingCode && { walletHandoff: enrollment.secret }) }),
            lastStampedAt: null,
            stampDates: [],
          },
          201,
        );
        return response;
      } catch (error) {
        if (salon && error instanceof Error && error.message === "Invalid referral code") {
          return jsonResponse({ message: "Check the referral code or phone number." }, 400);
        }
        if (hybridStore && error instanceof (await import("@/lib/hybrid/engine")).Conflict) {
          return jsonResponse({ message: error.message }, 409);
        }
        if (
          !isUniqueConstraintError(
            error,
          )
        ) {
          throw error;
        }

        if (pairingCode && await prisma.pharmacyCustomerPass.findUnique({
          where: { claimHash: enrollment!.pass.claimHash }, select: { serial: true },
        })) {
          return jsonResponse({ message: "That Wallet code is already in use. Ask the customer to get a new code." }, 409);
        }

        const fields =
          uniqueErrorFields(
            error,
          );

        if (
          fields.some((field) =>
            field
              .toLowerCase()
              .includes("phone"),
          )
        ) {
          return jsonResponse(
            {
              message:
                "A member with this phone number already exists.",
            },
            409,
          );
        }

        if (
          fields.some((field) =>
            field
              .toLowerCase()
              .includes("instagram"),
          )
        ) {
          return jsonResponse(
            {
              message:
                "A member with this Instagram username already exists.",
            },
            409,
          );
        }

        const memberNumberCollision =
          fields.length === 0 ||
          fields.some((field) =>
            field
              .toLowerCase()
              .includes(
                "membernumber",
              ),
          );

        if (
          memberNumberCollision
        ) {
          continue;
        }

        throw error;
      }
    }

    throw new Error(
      "Could not generate a unique member number.",
    );
  } catch (error) {
    console.error(
      "POST customer error:",
      error,
    );

    return jsonResponse(
      {
        message:
          "Failed to create customer.",
      },
      500,
    );
  }
}