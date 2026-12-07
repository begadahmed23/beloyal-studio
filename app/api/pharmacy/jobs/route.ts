import { refreshAlmaMedicationDesign, runPharmacyWalletJobs } from "@/lib/pharmacy/wallet-jobs";
import { NextResponse } from "next/server";

function pharmacyResponse(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
import { isPharmacySchedulerAuthorized } from "@/lib/pharmacy/scheduler-auth";

export const maxDuration = 60;

export async function GET(request: Request) {
  if (!await isPharmacySchedulerAuthorized(request.headers.get("authorization"))) {
    return pharmacyResponse({ message: "Unauthorized." }, 401);
  }
  try {
    const processed = await runPharmacyWalletJobs();
    await refreshAlmaMedicationDesign();
    return pharmacyResponse({ processed });
  }
  catch {
    console.error("Pharmacy scheduled worker failed.");
    return pharmacyResponse({ message: "Wallet worker failed." }, 500);
  }
}
