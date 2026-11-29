"use client";

import { useState } from "react";

export default function PharmacyWalletClaim() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  async function download() {
    if (busy) return;
    setBusy(true);
    setStatus("");
    try {
      const token = window.location.hash.slice(1);
      const response = await fetch("/api/pharmacy/customer-pass", { method: "PUT", body: token });
      if (!response.ok) throw new Error((await response.json()).message);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "beloyal-pharmacy.pkpass";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      history.replaceState(null, "", location.pathname);
      setStatus("Wallet pass downloaded. Open it on your iPhone to add it to Apple Wallet.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The Wallet pass could not be downloaded.");
    } finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-md space-y-4 rounded-3xl bg-[#FFF6E7] p-6 text-[#651E35] sm:mt-16">
    <h1 className="text-2xl font-semibold">Your verified pharmacy pass</h1>
    <p className="text-sm">Your pass shows your monthly medications and missing items. Medication names may appear on your device’s lock screen. Add the pass only to a device you control.</p>
    <button type="button" disabled={busy} className="min-h-11 rounded-xl bg-[#651E35] px-4 text-sm font-semibold text-white" onClick={() => void download()}>
      {busy ? "Preparing pass…" : "Download Apple Wallet pass"}
    </button>
    {status && <p role="status" className="text-sm">{status}</p>}
  </main>;
}
