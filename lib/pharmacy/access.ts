import { NextRequest, NextResponse } from "next/server";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { prisma } from "@/lib/prisma";
import { pharmacyProcessingEnabled } from "./config";
import { PharmacyError } from "./error";

export function pharmacyResponse(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function pharmacyRequest(request: NextRequest, adminOnly = false, maxBytes = 2048) {
  const access = await requireActiveCafe(request.headers);
  if (!access.allowed) throw new PharmacyError(access.message, access.status);
  const { cafe, user, cafeId } = access.authData;
  if (!cafeId || cafe?.businessType !== "PHARMACY" || !pharmacyProcessingEnabled(cafe.slug) ||
    (user.role !== "CAFE_ADMIN" && (adminOnly || user.role !== "CASHIER" || !user.cashierLocationId))) {
    throw new PharmacyError("Pharmacy staff access required.", 403);
  }
  const body = await pharmacyJsonBody(request, maxBytes);
  return { body, cafe, cafeId, user, isCashier: access.authData.isCashier };
}

export async function pharmacyJsonBody(request: NextRequest, maxBytes: number) {
  if (request.headers.get("origin") !== request.nextUrl.origin ||
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new PharmacyError("Invalid request origin or content type.", 403);
  }
  if (Number(request.headers.get("content-length")) > maxBytes) throw new PharmacyError("Request too large.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new PharmacyError("Invalid request.", 400);
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new PharmacyError("Request too large.", 413);
    }
    parts.push(part.value);
  }
  let body: unknown;
  try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts))); }
  catch { throw new PharmacyError("Invalid request.", 400); }
  return body;
}

export function pharmacyRouteError(error: unknown) {
  if (error instanceof PharmacyError) return pharmacyResponse({ message: error.message }, error.status);
  console.error("Pharmacy request failed.");
  return pharmacyResponse({ message: "The pharmacy request could not be completed. Try again." }, 500);
}

export async function pharmacyMember(cafeId: string, member: { id?: string; token?: string }) {
  const customer = await prisma.customer.findFirst({
    where: { cafeId, ...(member.token ? { publicToken: member.token.replace(/^BL:/, "") } : { id: member.id }) },
    select: { id: true },
  });
  if (!customer) throw new PharmacyError("Customer not found in this business.", 404);
  return { cafeId, customerId: customer.id };
}
