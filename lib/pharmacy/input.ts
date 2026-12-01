import { z } from "zod";
import { medicationCatalogueName, medicationNameMaxLength, normalizeMedicationName } from "./catalogue-name";

export const pharmacyMemberInput = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  token: z.string().trim().regex(/^(?:BL:)?[a-f0-9]{48}$/i).optional(),
}).refine(value => Boolean(value.id) !== Boolean(value.token));

const medicationList = {
  identityConfirmed: z.literal(true).optional(),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  medications: z.array(z.object({
    id: z.uuid().optional(),
    name: z.string().max(medicationNameMaxLength).regex(/^[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]+$/u).transform(normalizeMedicationName).pipe(z.string().min(1).max(medicationNameMaxLength)),
    supplied: z.boolean(),
  }).strict().refine(item => Boolean(item.id || medicationCatalogueName(item.name)), "Enter a valid medication name.")).max(24),
};

function uniqueMedications({ medications }: { medications: z.infer<typeof medicationList.medications> }) {
  const names = new Set(medications.map(item => item.name.replace(/\s+/gu, " ").toLowerCase()));
  const ids = medications.flatMap(item => item.id ? [item.id] : []);
  return names.size === medications.length && new Set(ids).size === ids.length;
}

export const pharmacyVisitInput = z.object({ ...medicationList, requestId: z.uuid() }).strict().refine(uniqueMedications, "Enter unique medication names.");
export const pharmacyEditInput = z.object(medicationList).strict().refine(uniqueMedications, "Enter unique medication names.");

export type PharmacyVisitInput = z.infer<typeof pharmacyVisitInput>;
