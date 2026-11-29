import { NextRequest } from "next/server";
import { pharmacyMember, pharmacyRequest, pharmacyResponse, pharmacyRouteError } from "@/lib/pharmacy/access";
import { pharmacyMemberInput } from "@/lib/pharmacy/input";
import { issueCustomerWalletClaim, privateWalletPassResponse, redeemCustomerWalletClaim } from "@/lib/pharmacy/apple";

export async function POST(request: NextRequest) {
  if (request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return redeem(request, true);
  try {
    const { body, cafeId, user } = await pharmacyRequest(request, true);
    const input = pharmacyMemberInput.safeParse(body);
    if (!input.success) return pharmacyResponse({ message: "Select a customer." }, 400);
    const token = await issueCustomerWalletClaim(await pharmacyMember(cafeId, input.data), user.id);
    return pharmacyResponse({ path: `/pharmacy/wallet#${token}` });
  } catch (error) { return pharmacyRouteError(error); }
}

export async function PUT(request: NextRequest) {
  return redeem(request, false);
}

async function redeem(request: NextRequest, form: boolean) {
  try {
    if (request.headers.get("origin") !== request.nextUrl.origin || Number(request.headers.get("content-length")) > 100) {
      return pharmacyResponse({ message: "Invalid Wallet request." }, 400);
    }
    const reader = request.body?.getReader();
    if (!reader) return pharmacyResponse({ message: "Invalid Wallet request." }, 400);
    let token = "";
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (chunk.value.length + token.length > (form ? 70 : 64)) {
        await reader.cancel();
        return pharmacyResponse({ message: "Invalid Wallet request." }, 400);
      }
      token += Buffer.from(chunk.value).toString("utf8");
    }
    const claim = form ? new URLSearchParams(token).get("claim") ?? "" : token;
    const pass = await redeemCustomerWalletClaim(claim);
    return pass ? privateWalletPassResponse(pass) : pharmacyResponse({ message: "The Wallet link expired or was already used." }, 404);
  } catch (error) { return pharmacyRouteError(error); }
}
