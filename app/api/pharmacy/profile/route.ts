import { z } from "zod";
import { refreshPharmacyPrivatePass } from "@/lib/pharmacy/wallet-jobs";
import { walletUpdatesEnabled } from "@/lib/wallet/config";
import { NextRequest } from "next/server";
import { pharmacyMember, pharmacyRequest, pharmacyResponse, pharmacyRouteError } from "@/lib/pharmacy/access";
import { pharmacyEditInput, pharmacyMemberInput } from "@/lib/pharmacy/input";
import { hasPharmacyWalletConsent } from "@/lib/pharmacy/consent";
import { prisma } from "@/lib/prisma";
import { consentFields, editPharmacyProfile, readMedicationProfile, withdrawPharmacyConsent } from "@/lib/pharmacy/medications";
import { pharmacyNamedAppleEnabled } from "@/lib/pharmacy/config";

export async function POST(request: NextRequest) {
  try {
    const { body, cafe, cafeId, user } = await pharmacyRequest(request);
    const input = pharmacyMemberInput.safeParse(body);
    if (!input.success) return pharmacyResponse({ message: "Select a customer." }, 400);
    const scope = await pharmacyMember(cafeId, input.data);
    const profile = await readMedicationProfile(scope, user.id);
    const admin = user.role === "CAFE_ADMIN";
    const member = admin ? await prisma.customer.findUnique({
      where: { cafeId_id: { cafeId, id: scope.customerId } }, select: { ...consentFields, pharmacyAppleReplacedAt: true },
    }) : null;
    const canIssuePass = Boolean(member && (member.pharmacyAppleReplacedAt || (profile?.identityVerified && hasPharmacyWalletConsent(member))) && pharmacyNamedAppleEnabled(cafe.slug) && walletUpdatesEnabled());
    const wallet = canIssuePass ? await prisma.pharmacyCustomerPass.findUnique({
      where: { cafeId_customerId: scope }, select: { claimHash: true },
    }) : null;
    return pharmacyResponse({ profile, canIssuePass,
      canRecordConsent: admin && (!profile || !profile.identityVerified || !member?.pharmacyWalletConsentAt),
      passStatus: wallet ? (wallet.claimHash ? "awaiting_install" : "claimed") : "not_issued",
    });
  } catch (error) { return pharmacyRouteError(error); }
}

export async function DELETE(request: NextRequest) {
  try {
    const { body, cafe, cafeId, user } = await pharmacyRequest(request, true);
    const input = pharmacyMemberInput.safeParse(body);
    if (!input.success) return pharmacyResponse({ message: "Select a customer." }, 400);
    const scope = await pharmacyMember(cafeId, input.data);
    await withdrawPharmacyConsent(scope, user.id);
    refreshPharmacyPrivatePass(cafeId, scope.customerId, cafe.slug);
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
