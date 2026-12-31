import { isJordan, jordanPhone, validJordanPhone } from "@/lib/business/jordan";
import { createWalletEnrollment, pharmacyWalletEnrollmentEnabled, walletEnrollmentCookie, walletSignupEnrollmentSeconds } from "@/lib/pharmacy/wallet-enrollment";
import { pharmacyProcessingEnabled } from "@/lib/pharmacy/config";
import { isEligibleForDirectPharmacyConsent, PHARMACY_CONSENT_VERSION } from "@/lib/pharmacy/consent";
import { randomBytes } from "crypto";

import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import {
  applyPublicRateLimit,
  publicApiRateLimiters,
} from "@/lib/public-api-security";

type RouteContext = {
  params: Promise<{
    slug: string;
  }>;
};

const MAX_REQUEST_BODY_BYTES = 2_000;

const CARD_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const joinRequestSchema = z
  .object({
    referral:z.string().regex(/^BL-[A-F0-9]{8}$/).optional(),
    action: z.enum(["join", "recover"]).default("join"),
    locationId: z.string().min(1).max(40).regex(/^[a-z0-9]+$/).optional(),
    privacyAccepted: z.boolean().optional(),
    marketingConsent: z.boolean().optional(),
    pharmacyWalletConsent: z.literal(true).optional(),
    pharmacyConsent: z.literal(PHARMACY_CONSENT_VERSION).optional(),

    name: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .optional(),

    phone: z.string().trim().max(32).optional(),
    instagram: z.string().trim().max(40).optional(),

    birthday: z
      .string()
      .trim()
      .max(10)
      .optional(),
  })
  .strict();

function normalizePhone(value: string) {
  return value.replace(/\D/g, "");
}

function normalizeName(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeInstagram(value: string) {
  return value
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

function createPublicToken() {
  return randomBytes(24).toString("hex");
}

function createMemberNumber() {
  const randomPart = randomBytes(4)
    .toString("hex")
    .toUpperCase();

  return `BL-${randomPart}`;
}

function getCardCookieName(cafeSlug: string) {
  return `beloyal_card_${cafeSlug}`;
}

function parseBirthday(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const birthday = new Date(
    Date.UTC(year, month - 1, day, 12)
  );

  if (
    birthday.getUTCFullYear() !== year ||
    birthday.getUTCMonth() !== month - 1 ||
    birthday.getUTCDate() !== day
  ) {
    return null;
  }

  const now = new Date();

  if (birthday > now) {
    return null;
  }

  const oldestAllowedBirthday = new Date(
    Date.UTC(
      now.getUTCFullYear() - 120,
      now.getUTCMonth(),
      now.getUTCDate(),
      12
    )
  );

  if (birthday < oldestAllowedBirthday) {
    return null;
  }

  return birthday;
}

function jsonResponse(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

function cardResponse(
  body: Record<string, unknown>,
  cafeSlug: string,
  token: string,
  status = 200
) {
  const response = NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });

  response.cookies.set({
    name: getCardCookieName(cafeSlug),
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: CARD_COOKIE_MAX_AGE,
  });

  return response;
}

async function readRequestBody(request: NextRequest) {
  const contentType = request.headers.get("content-type");

  if (
    !contentType ||
    !contentType.toLowerCase().includes("application/json")
  ) {
    return {
      error: jsonResponse(
        {
          error: "Content-Type must be application/json.",
        },
        415
      ),
    };
  }

  const declaredLength = Number(
    request.headers.get("content-length")
  );

  if (
    Number.isFinite(declaredLength) &&
    declaredLength > MAX_REQUEST_BODY_BYTES
  ) {
    return {
      error: jsonResponse(
        {
          error: "Request body is too large.",
        },
        413
      ),
    };
  }

  const rawBody = await request.text();
  const bodySize = new TextEncoder().encode(rawBody).length;

  if (bodySize === 0) {
    return {
      error: jsonResponse(
        {
          error: "Request body is required.",
        },
        400
      ),
    };
  }

  if (bodySize > MAX_REQUEST_BODY_BYTES) {
    return {
      error: jsonResponse(
        {
          error: "Request body is too large.",
        },
        413
      ),
    };
  }

  try {
    return {
      data: JSON.parse(rawBody) as unknown,
    };
  } catch {
    return {
      error: jsonResponse(
        {
          error: "Invalid JSON request.",
        },
        400
      ),
    };
  }
}

async function ensureCustomerToken(
  customerId: string,
  currentToken: string | null
) {
  if (currentToken) {
    return currentToken;
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const token = createPublicToken();

      const updatedCustomer = await prisma.customer.update({
        where: {
          id: customerId,
        },
        data: {
          publicToken: token,
        },
        select: {
          publicToken: true,
        },
      });

      if (!updatedCustomer.publicToken) {
        throw new Error("Customer token was not created.");
      }

      return updatedCustomer.publicToken;
    } catch (error) {
      if (
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        continue;
      }

      throw error;
    }
  }

  throw new Error("Customer token was not created.");
}

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const params = await context.params;
    const slugResult = slugSchema.safeParse(params.slug);

    if (!slugResult.success) {
      return jsonResponse(
        {
          error:
            "This loyalty program is currently unavailable.",
        },
        404
      );
    }

    const slug = slugResult.data;

    const rateLimitResponse = await applyPublicRateLimit(
      request,
      publicApiRateLimiters.join,
      slug
    );

    if (rateLimitResponse) {
      return rateLimitResponse;
    }

    const bodyResult = await readRequestBody(request);

    if (bodyResult.error) {
      return bodyResult.error;
    }

    const validationResult = joinRequestSchema.safeParse(
      bodyResult.data
    );

    if (!validationResult.success) {
      return jsonResponse(
        {
          error: "Please check the information entered.",
        },
        400
      );
    }

    const { action } = validationResult.data;

    const phone = (isJordan(slug) ? jordanPhone : normalizePhone)(
      validationResult.data.phone ?? ""
    );
    const cafe = await prisma.cafe.findUnique({
      where: {
        slug,
      },
      select: {
        id: true,
        isActive: true,
        businessType: true,loyaltyMode:true,
      },
    });

    if (!cafe || !cafe.isActive || (cafe.loyaltyMode==="HYBRID"&&!(await import("@/lib/hybrid/store")).enabled(slug))) {
      return jsonResponse(
        {
          error:
            "This loyalty program is currently unavailable.",
        },
        404
      );
    }

    if(cafe.loyaltyMode==="HYBRID"&&action==="join"&&(!validationResult.data.privacyAccepted||!validationResult.data.marketingConsent))return jsonResponse({error:"Confirm both consent boxes."},400);
    const pharmacy = cafe.businessType === "PHARMACY";
    const instagram = !pharmacy && action === "join"
      ? normalizeInstagram(validationResult.data.instagram ?? "")
      : "";

    const hasPhone = phone.length > 0;
    const hasInstagram = instagram.length > 0;

    if (!hasPhone) {
      return jsonResponse(
        { error: "Please enter your phone number." },
        400
      );
    }

    if (hasPhone && (isJordan(slug) ? !validJordanPhone(phone) : !/^01\d{9}$/.test(phone))) {
      return jsonResponse(
        { error: isJordan(slug) ? "Enter a Jordanian mobile number." : "Please enter a valid Egyptian 11-digit phone number." },
        400
      );
    }

    if (
      hasInstagram &&
      !/^[a-z0-9._]{1,30}$/.test(instagram)
    ) {
      return jsonResponse(
        { error: "Please enter a valid Instagram username." },
        400
      );
    }

    const medicationConsentRequired = pharmacy && pharmacyProcessingEnabled(slug);
    if (action === "join" && pharmacy && (!validationResult.data.privacyAccepted ||
      !validationResult.data.marketingConsent || (medicationConsentRequired && (!validationResult.data.pharmacyConsent || !validationResult.data.pharmacyWalletConsent)))) {
      return jsonResponse({ error: "Check every consent box to create your card." }, 400);
    }

    async function openExistingCard(customer: { id: string; publicToken: string | null; phone: string | null }) {
      if (!hasPhone || customer.phone !== phone) {
        return jsonResponse({ error: "A card already exists. To open it, use the phone number on your card or ask the business for your card link." }, 409);
      }

      const token = await ensureCustomerToken(customer.id, customer.publicToken);
      return cardResponse({ success: true, existingCustomer: true, token }, slug, token);
    }

    const existingCustomer =
      await prisma.customer.findFirst({
        where: {
          cafeId: cafe.id,
          OR: [
            ...(hasPhone ? [{ phone }] : []),
            ...(hasInstagram ? [{ instagram }] : []),
          ],
        },
        select: {
          id: true,
          publicToken: true,
          phone: true,
        },
      });

    if (existingCustomer) return await openExistingCard(existingCustomer);

    if (action === "recover") {
      return jsonResponse({ error: "We could not find a loyalty card with that phone number." }, 404);
    }

    if (validationResult.data.privacyAccepted !== true) return jsonResponse({ error: "Please acknowledge the privacy notice." }, 400);
    if (validationResult.data.marketingConsent !== true) return jsonResponse({ error: "Please confirm that you agree to receive offers." }, 400);
    const name = normalizeName(
      validationResult.data.name ?? ""
    );

    if (
      name.length < 2 ||
      name.length > 80 ||
      /[\u0000-\u001F\u007F]/.test(name)
    ) {
      return jsonResponse(
        {
          error: "Please enter a valid full name.",
        },
        400
      );
    }

    const birthdayValue =
      validationResult.data.birthday ?? "";

    const birthday = parseBirthday(birthdayValue);

    if (!birthday) {
      return jsonResponse(
        {
          error: "Please enter a valid birthday.",
        },
        400
      );
    }

    if (medicationConsentRequired && !isEligibleForDirectPharmacyConsent(birthday)) {
      return jsonResponse({ error: "Contact the pharmacy about consent for children under 15." }, 400);
    }

    const salon = slug === "rony-el-soury" && cafe.loyaltyMode === "POINTS";
    const referral = validationResult.data.referral;
    const locationId = validationResult.data.locationId;
    let joinLocation = locationId
      ? await prisma.cafeLocation.findUnique({
          where: { cafeId_id: { cafeId: cafe.id, id: locationId }, archivedAt: null },
          select: { id: true },
        })
      : null;

    if (slug === "point" && !joinLocation) {
      const active = await prisma.cafeLocation.findMany({where:{cafeId:cafe.id,archivedAt:null},select:{id:true},take:2});
      if (active.length === 1) joinLocation = active[0];
      else return jsonResponse({error:"Scan the QR code at your branch."},400);
    }
    const enrollment = pharmacyWalletEnrollmentEnabled({ ...cafe, slug }) ? createWalletEnrollment() : null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const acceptedAt = new Date();
        const create = (db: Prisma.TransactionClient) => db.customer.create({
          data: {
            cafeId: cafe.id,
            joinLocationId: joinLocation?.id,
            memberNumber: createMemberNumber(),
            publicToken: createPublicToken(),
            name,
            phone: hasPhone ? phone : null,
            instagram: hasInstagram ? instagram : null,
            birthday,
            stamps: 0,
            privacyAcceptedAt: acceptedAt,
            privacyVersion: "2026-11-18",
            marketingConsentAt: acceptedAt,
            // New members never receive an ordinary Apple pass.
            ...(enrollment && { pharmacyAppleReplacedAt: acceptedAt, pharmacyCustomerPass: { create: enrollment.pass } }),
            ...(medicationConsentRequired && {
              pharmacyConsentAt: acceptedAt, pharmacyWalletConsentAt: acceptedAt, pharmacyConsentVersion: PHARMACY_CONSENT_VERSION,
            }),
          },
          select: { id:true, publicToken: true },
        });
        const customer=cafe.loyaltyMode==="HYBRID"?await prisma.$transaction(async tx=>{
          const u=await create(tx)
          await (await import("@/lib/hybrid/store")).enroll(tx,cafe.id,u.id,joinLocation?.id??"online",validationResult.data.referral)
          return u
        }) : salon && referral ? await prisma.$transaction(async tx => {
          const created = await create(tx);
          const { registerInvitation } = await import("@/lib/business/salon-referrals");
          await registerInvitation(tx, cafe.id, created.id, phone, referral);
          return created;
        }) : await create(prisma);

        if (!customer.publicToken) {
          throw new Error(
            "Customer token was not created."
          );
        }

        const response = cardResponse(
          {
            success: true,
            existingCustomer: false,
            token: customer.publicToken,
          },
          slug,
          customer.publicToken,
          201
        );
        if (enrollment) response.cookies.set(walletEnrollmentCookie(customer.publicToken), enrollment.secret, {
          httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict",
          path: "/", maxAge: walletSignupEnrollmentSeconds,
        });
        return response;
      } catch (error) {
        if ((salon || cafe.loyaltyMode==="HYBRID") && error instanceof Error && error.message==="Invalid referral code") {
          return jsonResponse({error:"Check the referral code or leave it blank."},400);
        }
        if (
          error instanceof
            Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          const customerCreatedByAnotherRequest =
            await prisma.customer.findFirst({
              where: {
                cafeId: cafe.id,
                OR: [
                  ...(hasPhone ? [{ phone }] : []),
                  ...(hasInstagram ? [{ instagram }] : []),
                ],
              },
              select: {
                id: true,
                publicToken: true,
                phone: true,
              },
            });

          if (customerCreatedByAnotherRequest) {
            return await openExistingCard(customerCreatedByAnotherRequest);
          }

          continue;
        }

        throw error;
      }
    }

    return jsonResponse(
      {
        error:
          "We could not generate a membership number. Please try again.",
      },
      500
    );
  } catch (error) {
    console.error(
      "Customer self-registration failed:",
      error
    );

    return jsonResponse(
      {
        error:
          "Something went wrong while accessing your loyalty card.",
      },
      500
    );
  }
}
