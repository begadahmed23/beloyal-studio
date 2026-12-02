import { randomUUID } from "node:crypto";
import { newCredentialAccount } from "@/lib/auth/credentials";
import { getCashierLocation, withStoreCapacity } from "./store-capacity";

export async function provisionStaff({ cafeId, name, email, password, role, locationId }: {
  cafeId: string;
  name: string;
  email: string;
  password: string;
  role: "CAFE_ADMIN" | "CASHIER";
  locationId: string;
}) {
  const id = randomUUID();
  const credential = await newCredentialAccount(id, password);

  return withStoreCapacity(cafeId, async (tx, limit) => {
    const cashierLocationId = role === "CASHIER"
      ? await getCashierLocation(tx, cafeId, limit, locationId)
      : null;
    return tx.user.create({
      data: {
        id,
        name,
        email,
        role,
        staffCafeId: cafeId,
        cashierLocationId,
        accounts: { create: credential },
      },
      select: { id: true, name: true, email: true, role: true, isEnabled: true, createdAt: true },
    });
  });
}
