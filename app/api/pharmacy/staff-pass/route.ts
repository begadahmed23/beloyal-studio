import { NextRequest } from "next/server";
import { requireActiveCafe } from "@/lib/require-active-cafe";
import { walletUpdatesEnabled } from "@/lib/wallet/config";
import { pharmacyProcessingEnabled } from "@/lib/pharmacy/config";
import { createPrivatePharmacyApplePass, findPrivatePharmacyPass, getStaffWalletPass, privateWalletPassResponse } from "@/lib/pharmacy/apple";
import { pharmacyResponse, pharmacyRouteError } from "@/lib/pharmacy/access";

export async function GET(request: NextRequest) {
  try {
    const access = await requireActiveCafe(request.headers);
    if (!access.allowed) return pharmacyResponse({ message: access.message }, access.status);
    const { cafeId, cafe, user } = access.authData;
    if (!cafeId || cafe?.businessType !== "PHARMACY" || user.role !== "CAFE_ADMIN" ||
      user.cafeId !== cafeId || !pharmacyProcessingEnabled(cafe.slug) || !walletUpdatesEnabled()) {
      return pharmacyResponse({ message: "An Apple Wallet administrator pass is unavailable." }, 403);
    }
    const entry = await findPrivatePharmacyPass(await getStaffWalletPass(cafeId, user.id));
    return entry ? privateWalletPassResponse(await createPrivatePharmacyApplePass(entry)) : pharmacyResponse({ message: "Pass unavailable." }, 404);
  } catch (error) { return pharmacyRouteError(error); }
}
