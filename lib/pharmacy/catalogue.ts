import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { medicationCatalogueName } from "./catalogue-name";
import { PharmacyError } from "./error";

const dailySubmissionLimit = 240;
const pendingSubmissionLimit = 500;

async function takeQuota(db: Prisma.TransactionClient, cafeId: string, purpose: string, window: number, amount: number, limit: number) {
  const affected = await db.$executeRaw`
    INSERT INTO "MedicationCatalogueLimit" ("cafeId", "purpose", "window", "count")
    VALUES (${cafeId}, ${purpose}, ${window}, ${amount})
    ON CONFLICT ("cafeId", "purpose") DO UPDATE SET
      "window" = EXCLUDED."window",
      "count" = CASE WHEN "MedicationCatalogueLimit"."window" = EXCLUDED."window"
        THEN "MedicationCatalogueLimit"."count" + EXCLUDED."count" ELSE EXCLUDED."count" END
    WHERE "MedicationCatalogueLimit"."window" < EXCLUDED."window"
      OR ("MedicationCatalogueLimit"."window" = EXCLUDED."window"
        AND "MedicationCatalogueLimit"."count" + EXCLUDED."count" <= ${limit})
  `;
  if (!affected) throw new PharmacyError("Medication catalogue limit reached. Please try again later.", 429);
}

export async function registerMedicationNames(tx: Prisma.TransactionClient, cafeId: string, names: string[]) {
  const entries = names.map(value => {
    const entry = medicationCatalogueName(value);
    if (!entry) throw new PharmacyError("Enter valid medication names using letters, numbers and medication punctuation.", 400);
    return entry;
  }).sort((a, b) => a.key.localeCompare(b.key));
  if (!entries.length) return;

  const keys = entries.map(entry => entry.key);
  const known = await tx.medicationCatalogueEntry.findMany({
    where: { key: { in: keys }, OR: [
      { approvedName: { not: null } }, { mergedInto: { not: null } }, { submissions: { some: { cafeId } } },
    ] }, select: { key: true },
  });
  const knownKeys = new Set(known.map(entry => entry.key));
  const pending = entries.filter(entry => !knownKeys.has(entry.key));
  if (!pending.length) return;

  await takeQuota(tx, cafeId, "submission", Math.floor(Date.now() / 86_400_000), pending.length, dailySubmissionLimit);
  const count = await tx.medicationCatalogueSubmission.count({ where: { cafeId } });
  if (count + pending.length > pendingSubmissionLimit) {
    throw new PharmacyError("Too many medication names are awaiting catalogue review.", 429);
  }

  await tx.medicationCatalogueEntry.createMany({ data: pending.map(({ key }) => ({ key })), skipDuplicates: true });
  await tx.medicationCatalogueSubmission.createMany({ data: pending.map(entry => ({ cafeId, ...entry })), skipDuplicates: true });
}

export async function searchMedicationCatalogue(cafeId: string, key: string) {
  await takeQuota(prisma, cafeId, "search", Math.floor(Date.now() / 60_000), 1, 240);
  const prefix = key.replaceAll("%", "\\%") + "%";
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SET LOCAL pg_trgm.similarity_threshold = 0.2`;
    return tx.$queryRaw<{ name: string }[]>`
    SELECT name FROM (
      SELECT DISTINCT ON (name) name, rank, similarity FROM (
        SELECT COALESCE(target."approvedName", entry."approvedName", own.name) AS name,
          CASE WHEN entry.key = ${key} THEN 0 WHEN entry.key LIKE ${prefix} THEN 1 ELSE 2 END AS rank,
          greatest(similarity(entry.key, ${key}), word_similarity(${key}, entry.key)) AS similarity
        FROM "MedicationCatalogueEntry" entry
        LEFT JOIN "MedicationCatalogueEntry" target ON target.key = entry."mergedInto"
        LEFT JOIN "MedicationCatalogueSubmission" own ON own.key = entry.key AND own."cafeId" = ${cafeId}
        WHERE (entry."approvedName" IS NOT NULL OR target."approvedName" IS NOT NULL OR own.name IS NOT NULL)
          AND (entry.key LIKE ${prefix} OR (char_length(${key}) >= 3 AND entry.key % ${key}))
      ) matches ORDER BY name, rank, similarity DESC
    ) unique_matches ORDER BY rank, similarity DESC, name LIMIT 8
    `;
  });
}

export type CatalogueReview =
  | { action: "approve" | "delete"; key: string }
  | { action: "merge"; key: string; target: string };

export async function reviewMedicationCatalogue(input: CatalogueReview) {
  await prisma.$transaction(async tx => {
    const entry = await tx.medicationCatalogueEntry.findUnique({
      where: { key: input.key }, include: { submissions: { orderBy: [{ createdAt: "asc" }, { name: "asc" }], take: 1 } },
    });
    if (!entry || entry.mergedInto) throw new PharmacyError("Catalogue entry unavailable.", 404);
    if (input.action === "delete") {
      await tx.medicationCatalogueEntry.delete({ where: { key: entry.key } });
      return;
    }
    if (input.action === "approve") {
      const name = entry.approvedName ?? entry.submissions[0]?.name;
      if (!name) throw new PharmacyError("No medication name to approve.", 409);
      await tx.medicationCatalogueEntry.update({ where: { key: entry.key }, data: { approvedName: name } });
    } else if (input.action === "merge") {
      const target = await tx.medicationCatalogueEntry.findUnique({ where: { key: input.target } });
      if (!target?.approvedName || target.key === entry.key) throw new PharmacyError("Select a different approved medication.", 400);
      await tx.medicationCatalogueEntry.updateMany({ where: { mergedInto: entry.key }, data: { mergedInto: target.key } });
      await tx.medicationCatalogueEntry.update({ where: { key: entry.key }, data: { approvedName: null, mergedInto: target.key } });
    }
    await tx.medicationCatalogueSubmission.deleteMany({ where: { key: entry.key } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
