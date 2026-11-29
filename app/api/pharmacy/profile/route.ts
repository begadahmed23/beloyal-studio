import { z } from "zod";
import { refreshPharmacyPrivatePass } from "@/lib/pharmacy/wallet-jobs";
import { walletUpdatesEnabled } from "@/lib/wallet/config";
import { NextRequest } from "next/server";
import { pharmacyMember, pharmacyRequest, pharmacyResponse, pharmacyRouteError } from "@/lib/pharmacy/access";
import { pharmacyEditInput, pharmacyMemberInput } from "@/lib/pharmacy/input";
import { editPharmacyProfile, readMedicationProfile, withdrawPharmacyConsent } from "@/lib/pharmacy/medications";
import { pharmacyNamedAppleEnabled } from "@/lib/pharmacy/config";

export async function POST(request: NextRequest) {
  try {
    const { body, cafe, cafeId, user } = await pharmacyRequest(request);
    const input = pharmacyMemberInput.safeParse(body);
    if (!input.success) return pharmacyResponse({ message: "Select a customer." }, 400);
    const scope = await pharmacyMember(cafeId, input.data);
    return pharmacyResponse({
      profile: await readMedicationProfile(scope, user.id),
      canIssuePass: user.role === "CAFE_ADMIN" && pharmacyNamedAppleEnabled(cafe.slug) && walletUpdatesEnabled(),
    });
  } catch (error) { return pharmacyRouteError(error); }
}

export async function DELETE(request: NextRequest) {
  try {
    const { body, cafeId, user } = await pharmacyRequest(request, true);
    const input = pharmacyMemberInput.safeParse(body);
    if (!input.success) return pharmacyResponse({ message: "Select a customer." }, 400);
    await withdrawPharmacyConsent(await pharmacyMember(cafeId, input.data), user.id);
    return pharmacyResponse({ ok: true });
  } catch (error) { return pharmacyRouteError(error); }
}

export async function PATCH(request: NextRequest) {
  try {
    const { body, cafeId, cafe, user } = await pharmacyRequest(request, true, 24_000);
    const input = z.object({ member: pharmacyMemberInput, profile: pharmacyEditInput }).strict().safeParse(body);
    if (!input.success) return pharmacyResponse({ message: "Enter unique, valid medication names." }, 400);
    const scope = await pharmacyMember(cafeId, input.data.member);
    await editPharmacyProfile(scope, user.id, input.data.profile);
    refreshPharmacyPrivatePass(cafeId, scope.customerId, cafe.slug);
    return pharmacyResponse({ ok: true });
  } catch (error) { return pharmacyRouteError(error); }
}
