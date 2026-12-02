import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { newCredentialAccount } from "@/lib/auth/credentials";
import { isStrongPassword, passwordRequirements } from "@/lib/auth/password-policy";
import { requireSuperAdmin } from "@/lib/require-super-admin";
import { StoreCapacityError, withStoreCapacity } from "@/lib/business/store-capacity";

const ownerInput = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().refine(isStrongPassword, passwordRequirements),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ cafeId: string }> }) {
  if (request.headers.get("origin") !== request.nextUrl.origin || !await requireSuperAdmin(request.headers)) {
    return NextResponse.json({ message: "Studio access required." }, { status: 403 });
  }
  const input = ownerInput.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return NextResponse.json({ message: "Enter a valid owner name and email. " + passwordRequirements }, { status: 400 });
  }
  const { cafeId } = await params;
  try {
    const { name, email, password } = input.data;
    const id = randomUUID();
    const credential = await newCredentialAccount(id, password);
    const user = await withStoreCapacity(cafeId, async tx => {
      if (await tx.user.findUnique({ where: { cafeId }, select: { id: true } })) {
        throw new StoreCapacityError("This business already has an owner.");
      }
      return tx.user.create({
        select: { id: true, name: true, email: true },
        data: { id, name, email, role: "CAFE_ADMIN", cafeId, accounts: { create: credential } },
      });
    });
    return NextResponse.json({ user });
  } catch (error) {
    if (error instanceof StoreCapacityError) return NextResponse.json({ message: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ message: "This email is already in use." }, { status: 409 });
    }
    console.error("Studio owner provisioning failed", error instanceof Error ? error.name : "Unknown error");
    return NextResponse.json({ message: "Unable to create the owner account." }, { status: 500 });
  }
}
