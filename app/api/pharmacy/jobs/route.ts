import { timingSafeEqual } from "node:crypto";
import { runPharmacyWalletJobs } from "@/lib/pharmacy/wallet-jobs";
import { pharmacyResponse } from "@/lib/pharmacy/access";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret || secret.length < 32) return pharmacyResponse({ message: "Scheduler unavailable." }, 503);
  const expected = Buffer.from(`Bearer ${secret}`);
  const supplied = Buffer.from(authorization);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return pharmacyResponse({ message: "Unauthorized." }, 401);
  }
  try { return pharmacyResponse({ processed: await runPharmacyWalletJobs() }); }
  catch {
    console.error("Pharmacy scheduled worker failed.");
    return pharmacyResponse({ message: "Wallet worker failed." }, 500);
  }
}
