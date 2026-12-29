import { pharmacyProcessingEnabled } from "@/lib/pharmacy/config";
import { hasPharmacyConsent, isEligibleForDirectPharmacyConsent } from "@/lib/pharmacy/consent";
import { pharmacyVisitInput } from "@/lib/pharmacy/input";
import { consentFields, PharmacyError, recordPharmacyVisit } from "@/lib/pharmacy/medications";
import { refreshPharmacyPrivatePass, schedulePharmacyWalletJobs } from "@/lib/pharmacy/wallet-jobs";
import { scheduleWalletUpdate } from "@/lib/wallet/updates";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { getLoyaltyProgressTarget } from "@/lib/business/loyalty-target";
import { isSpendingTrackingEnabled } from "@/lib/business/spending-tracking";

export const maxDuration = 120;

const MAX_REQUEST_BODY_BYTES = 500;
import { isJordan } from "@/lib/business/jordan";

const MAX_TRANSACTION_ATTEMPTS = 3;

const requestSchema = z
  .object({
    id: z.string().trim().min(1).max(100).optional(),
    token: z.string().trim().max(100).optional(),
    pharmacyVisit: pharmacyVisitInput.optional(),
    purchaseItem: z.string().trim().min(1).max(120).regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u).optional(),
    purchaseAmount: z.number().finite().nonnegative().max(9999999999.99).refine(v => Math.round(v * 100) === v * 100 || Math.abs(Math.round(v * 100) - v * 100) < 0.000001, "Up to two decimal places allowed").nullable().optional(),
  })
  .strict()
  .refine((value) => Boolean(value.id || value.token), {
    message: "Customer ID or customer scan code is required.",
  });

const publicTokenSchema = z
  .string()
  .regex(/^[a-f0-9]{48}$/i);

function extractPublicToken(value: string) {
  const cleanedValue = value.trim();

  return cleanedValue.startsWith("BL:")
    ? cleanedValue.slice(3).trim()
    : cleanedValue;
}

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function readRequestBody(request: NextRequest, maxBytes: number) {
  const contentType = request.headers.get("content-type");

  if (
    !contentType ||
    (maxBytes === MAX_REQUEST_BODY_BYTES ? !contentType.toLowerCase().includes("application/json") :
      contentType.split(";")[0].trim().toLowerCase() !== "application/json")
  ) {
    return {
      error: jsonResponse(
        {
          message: "Content-Type must be application/json.",
        },
        415,
      ),
    };
  }

  const declaredLength = Number(
    request.headers.get("content-length"),
  );

  if (
    Number.isFinite(declaredLength) &&
    declaredLength > maxBytes
  ) {
    return {
      error: jsonResponse(
        {
          message: "Request body is too large.",
        },
        413,
      ),
    };
  }

  const reader = request.body?.getReader();
  const parts: Uint8Array[] = [];
  let bodySize = 0;
  while (reader) {
    const part = await reader.read();
    if (part.done) break;
    bodySize += part.value.length;
    if (bodySize > maxBytes) {
      await reader.cancel();
      return { error: jsonResponse({ message: "Request body is too large." }, 413) };
    }
    parts.push(part.value);
  }

  if (bodySize === 0) {
    return {
      error: jsonResponse(
        {
          message:
            "Customer ID or customer scan code is required.",
        },
        400,
      ),
    };
  }

  if (bodySize > maxBytes) {
    return {
      error: jsonResponse(
        {
          message: "Request body is too large.",
        },
        413,
      ),
    };
  }

  try {
    return {
      data: JSON.parse(new TextDecoder("utf-8", { fatal: maxBytes !== MAX_REQUEST_BODY_BYTES }).decode(Buffer.concat(parts))) as unknown,
    };
  } catch {
    return {
      error: jsonResponse(
        {
          message: "Invalid JSON request.",
        },
        400,
      ),
    };
  }
}

export async function POST(request: NextRequest) {
  const access = await requireActiveCafe(request.headers);

  if (!access.allowed) {
    return jsonResponse(
      {
        message: access.message,
      },
      access.status,
    );
  }

  const { authData } = access;
  if (authData.cafe?.loyaltyMode === "HYBRID") return Response.json({error:"Use Hybrid checkout"},{status:403});
  if (authData.cafe?.loyaltyMode === "POINTS") {
    return NextResponse.json({ message: "Use points loyalty for this business." }, { status: 409 });
  }

  if (!authData.cafe || !authData.cafeId) {
    return jsonResponse(
      {
        message: "Business account required.",
      },
      403,
    );
  }

  const cafeId = authData.cafeId;
  const pharmacy = authData.cafe.businessType === "PHARMACY" && pharmacyProcessingEnabled(authData.cafe.slug);
  const authorizedPharmacyStaff = authData.user.role === "CAFE_ADMIN" ||
    (authData.user.role === "CASHIER" && Boolean(authData.user.cashierLocationId));
  if (pharmacy && (!authorizedPharmacyStaff || request.headers.get("origin") !== request.nextUrl.origin)) {
    return jsonResponse({ message: "Pharmacy staff access required." }, 403);
  }
  try {
    const bodyResult = await readRequestBody(request, pharmacy ? 24_000 : MAX_REQUEST_BODY_BYTES);

    if (bodyResult.error) {
      return bodyResult.error;
    }

    const validationResult =
      requestSchema.safeParse(bodyResult.data);

    if (!validationResult.success) {
      return jsonResponse(
        {
          message:
            validationResult.error.issues[0]?.message ||
            "Invalid request.",
        },
        400,
      );
    }

    const visit = validationResult.data.pharmacyVisit;
    if (visit && !pharmacy) return jsonResponse({ message: "Medication tracking is unavailable." }, 403);
    const spendingEnabled = isSpendingTrackingEnabled(authData.cafe);
    if (!spendingEnabled && validationResult.data.purchaseAmount !== undefined) {
      return jsonResponse({ message: "Purchase tracking is not enabled for this business." }, 400);
    }
    const purchaseAmount = spendingEnabled && validationResult.data.purchaseAmount !== undefined
      ? validationResult.data.purchaseAmount : null;

    const { purchaseItem } = validationResult.data;
    if (isJordan(authData.cafe.slug) ? Boolean(purchaseItem) !== (purchaseAmount !== null) : purchaseItem !== undefined) {
      return jsonResponse({ message: "Check the purchase amount and item." }, 400);
    }

    const customerId =
      validationResult.data.id?.trim() ?? "";

    const rawToken =
      validationResult.data.token?.trim() ?? "";

    const publicToken = rawToken
      ? extractPublicToken(rawToken)
      : "";

    if (
      publicToken &&
      !publicTokenSchema.safeParse(publicToken).success
    ) {
      return jsonResponse(
        {
          message:
            "This member does not belong to this business.",
        },
        404,
      );
    }

    const customer = await prisma.customer.findFirst({
      where: {
        cafeId: authData.cafeId,

        ...(publicToken
          ? {
              publicToken,
            }
          : {
              id: customerId,
            }),
      },
      select: {
        id: true,
      },
    });

    if (!customer) {
      return jsonResponse(
        {
          message:
            "This member does not belong to this business.",
        },
        404,
      );
    }

    const rewardTarget = Math.max(
      authData.cafe.rewardTarget,
      1,
    );

    const paidStampTarget = getLoyaltyProgressTarget({
      businessType: authData.cafe.businessType,
      rewardTarget,
    });
    const isBarbershop =
      authData.cafe.businessType === "BARBERSHOP";
    const loyaltyUnit = isBarbershop ? "visit" : "stamp";

    for (
      let attempt = 0;
      attempt < MAX_TRANSACTION_ATTEMPTS;
      attempt += 1
    ) {
      try {
        const result = await prisma.$transaction(
          async (transaction) => {
            const currentCustomer =
              await transaction.customer.findFirst({
                where: {
                  id: customer.id,
                  cafeId: authData.cafeId,
                },
                select: {
                  id: true,
                  milestoneUsed: true, stamps: true,
                  rewardEarnedAt: true,
                  birthday: true,
                  ...consentFields,
                },
              });

            if (!currentCustomer) {
              return {
                type: "not-found" as const,
              };
            }

            if (pharmacy) {
              const consented = hasPharmacyConsent(currentCustomer) && isEligibleForDirectPharmacyConsent(currentCustomer.birthday);
              if (visit && !consented) throw new PharmacyError("Customer medication consent is required.", 403);
              if (!visit && consented) throw new PharmacyError("Review the medication checklist before saving the visit.", 409);
              if (visit && await transaction.pharmacyVisit.findUnique({
                where: { cafeId_customerId_requestId: { cafeId, customerId: customer.id, requestId: visit.requestId } },
                select: { requestId: true },
              })) return { type: "already-saved" as const };
            }

            /*
             * Once a reward has been earned, it stays
             * locked until redemption.
             *
             * Future café target changes do not remove it.
             */
            if (currentCustomer.rewardEarnedAt) {
              return {
                type: "reward-ready" as const,
              };
            }

            /*
             * If the customer's existing stamps already
             * satisfy the current requirement, lock the
             * reward before returning.
             */
            if (
              currentCustomer.stamps >= paidStampTarget
            ) {
              await transaction.customer.update({
                where: {
                  id: currentCustomer.id,
                },
                data: {
                  rewardEarnedAt: new Date(),
                },
              });

              return {
                type: "reward-ready" as const,
              };
            }

            const newStampCount =
              currentCustomer.stamps + 1;

            const rewardWillBeEarned =
              newStampCount >= paidStampTarget;

            const earnedAt =
              rewardWillBeEarned
                ? new Date()
                : null;

            /*
             * Add the stamp and, when this stamp completes
             * the requirement, permanently lock the reward.
             */
            const updateResult =
              await transaction.customer.updateMany({
                where: {
                  id: currentCustomer.id,
                  cafeId: authData.cafeId,
                  rewardEarnedAt: null,
                  stamps: {
                    lt: paidStampTarget,
                  },
                },
                data: {
                  stamps: {
                    increment: 1,
                  },

                  ...(earnedAt
                    ? {
                        rewardEarnedAt: earnedAt,
                      }
                    : {}),
                },
              });

            if (updateResult.count !== 1) {
              return {
                type: "reward-ready" as const,
              };
            }

            /*
             * Keep audit history synchronized with stamps.
             */
            const stampTransaction =
              await transaction.stampTransaction.create({
                data: {
                  cafeId: authData.cafeId,
                  customerId: currentCustomer.id,
                  userId: authData.user.id,
                  locationId: authData.isCashier ? authData.user.cashierLocationId : null,
                  type: "ADD",
                  ...(spendingEnabled && purchaseAmount !== null ? { purchaseAmount: new Prisma.Decimal(purchaseAmount.toFixed(2)) } : {}),
                  description: purchaseItem ? "Purchase: " + purchaseItem : isBarbershop
                    ? "Barbershop visit recorded"
                    : "Stamp added",
                },
                select: {
                  createdAt: true,
                },
              });

            const staffDueAt = visit ? await recordPharmacyVisit(transaction, { cafeId, customerId: customer.id }, authData.user.id, visit) : null;

            const updatedCustomer =
              await transaction.customer.findUniqueOrThrow({
                where: {
                  id: currentCustomer.id,
                },
                select: {
                  id: true,
                  memberNumber: true,
                  publicToken: true,
                  name: true,
                  phone: true,
                  birthday: true,
                  milestoneUsed: true, stamps: true,
                  rewardEarnedAt: true,
                  createdAt: true,
                  updatedAt: true,
                },
              });

            return {
              type: "success" as const,
              updatedCustomer,
              staffDueAt,
              stampCreatedAt:
                stampTransaction.createdAt,
            };
          },
          {
            isolationLevel:
              Prisma.TransactionIsolationLevel.Serializable,
          },
        );

        if (result.type === "not-found") {
          return jsonResponse(
            {
              message:
                "This member does not belong to this business.",
            },
            404,
          );
        }

        if (result.type === "already-saved") return jsonResponse({ message: "Visit already recorded. Refresh the member list to see the updated balance." }, 409);
        if (result.type === "reward-ready") {
          return jsonResponse(
            {
              message: `${
                authData.cafe.rewardName || "Reward"
              } is ready. Redeem it instead of adding another stamp.`,
              rewardReady: true,
            },
            409,
          );
        }

        if (visit) schedulePharmacyWalletJobs(cafeId, result.updatedCustomer.id, authData.cafe.slug, result.staffDueAt);
        else if (pharmacy) refreshPharmacyPrivatePass(cafeId, result.updatedCustomer.id, authData.cafe.slug);
        scheduleWalletUpdate(result.updatedCustomer.id);

        const rewardReady = Boolean(
          result.updatedCustomer.rewardEarnedAt,
        );

        return jsonResponse({
          customer: {
            ...result.updatedCustomer,
            stampDates: [],
          },

          stampCreatedAt:
            result.stampCreatedAt,

          rewardTarget: paidStampTarget,

          rewardReady,

          rewardName:
            authData.cafe.rewardName ||
            "Reward",

          message: rewardReady
            ? `${
                authData.cafe.rewardName || "Reward"
              } is now ready.`
            : isBarbershop
              ? "Visit recorded successfully."
              : "Stamp added successfully.",
        });
      } catch (error) {
        if (
          error instanceof
            Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" || (visit && error.code === "P2002")) &&
          attempt < MAX_TRANSACTION_ATTEMPTS - 1
        ) {
          continue;
        }

        throw error;
      }
    }

    return jsonResponse(
      {
        message:
          `The ${loyaltyUnit} could not be recorded safely. Please try again.`,
      },
      409,
    );
  } catch (error) {
    if (error instanceof PharmacyError) return jsonResponse({ message: error.message }, error.status);
    if (pharmacy) console.error("Pharmacy stamp failed.");
    else console.error("Add stamp error:", error);

    return jsonResponse(
      {
        message: authData.cafe.businessType === "BARBERSHOP"
          ? "Failed to record visit."
          : "Failed to add stamp.",
      },
      500,
    );
  }
}
