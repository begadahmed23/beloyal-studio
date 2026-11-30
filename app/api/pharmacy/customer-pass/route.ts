import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { pharmacyMember, pharmacyRequest, pharmacyResponse, pharmacyRouteError } from "@/lib/pharmacy/access";
import { pharmacyMemberInput } from "@/lib/pharmacy/input";
import { pairCustomerWallet, privateWalletPassResponse, redeemCustomerWalletClaim } from "@/lib/pharmacy/apple";
import { walletEnrollmentSeconds, walletPairingCode, walletPairingCodePattern, walletPairingCookie } from "@/lib/pharmacy/wallet-enrollment";
import { applyPublicRateLimit, publicApiRateLimiters } from "@/lib/public-api-security";

export async function POST(request: NextRequest) {
  try {
    const { body, cafeId, user } = await pharmacyRequest(request, true);
    const input = pharmacyMemberInput.safeParse(body && typeof body === "object" && "member" in body ? body.member : null);
    const code = body && typeof body === "object" && "code" in body ? body.code : null;
    if (!input.success || typeof code !== "string" || !walletPairingCodePattern.test(code)) {
      return pharmacyResponse({ message: "Select a member and enter their Wallet code." }, 400);
    }
    await pairCustomerWallet(await pharmacyMember(cafeId, input.data), user.id, code);
    return pharmacyResponse({ ok: true });
  } catch (error) { return pharmacyRouteError(error); }
}

export async function PUT(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) return pharmacyResponse({ message: "Invalid Wallet request." }, 403);
  try {
    const limited = await applyPublicRateLimit(request, publicApiRateLimiters.card, "pharmacy-wallet-pairing");
    if (limited) return limited;
    const secret = randomBytes(32).toString("hex");
    const response = pharmacyResponse({ code: walletPairingCode(secret) });
    response.cookies.set(walletPairingCookie, secret, {
      httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: walletEnrollmentSeconds,
    });
    return response;
  } catch (error) { return pharmacyRouteError(error); }
}

export async function GET(request: NextRequest) {
  try {
    const secret = request.cookies.get(walletPairingCookie)?.value;
    if (secret) {
      const limited = await applyPublicRateLimit(request, publicApiRateLimiters.card, "pharmacy-wallet-download");
      if (limited) return limited;
      const pass = await redeemCustomerWalletClaim(secret, "pairing");
      if (pass) {
        const response = privateWalletPassResponse(pass);
        response.headers.append("Set-Cookie", `${walletPairingCookie}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict`);
        return response;
      }
    }
    return pharmacyResponse({ message: "Ask the pharmacy to pair your code before adding the card. Codes expire after 10 minutes." }, 404);
  } catch (error) { return pharmacyRouteError(error); }
}
