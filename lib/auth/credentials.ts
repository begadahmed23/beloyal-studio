import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { prisma } from "@/lib/prisma";

export const credentialPassword = { hash: hashPassword, verify: verifyPassword };

export async function newCredentialAccount(userId: string, password: string) {
  return {
    id: randomUUID(),
    accountId: userId,
    providerId: "credential",
    password: await credentialPassword.hash(password),
  };
}

export async function resetCredentialPassword(userId: string, password: string) {
  const hash = await credentialPassword.hash(password);

  await prisma.$transaction(async (tx) => {
    const updated = await tx.account.updateMany({
      where: { userId, providerId: "credential" },
      data: { password: hash },
    });

    if (updated.count !== 1) {
      throw new Error("The password account could not be found.");
    }

    await tx.session.deleteMany({ where: { userId } });
  });
}
