"use client";

import { useState } from "react";
import { Pill } from "lucide-react";

export default function PharmacyWalletPairing() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function getCode() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/pharmacy/customer-pass", { method: "PUT" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error);
      setCode(body.code);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not get a Wallet code.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="grid min-h-dvh place-items-center bg-[#f3e7d8] p-5">
    <section className="w-full max-w-md overflow-hidden rounded-[30px] border border-[#ad864a]/50 bg-[#fff6e7] text-[#4b1628] shadow-[0_20px_70px_#51172b22]">
      <header className="flex items-center gap-4 bg-gradient-to-br from-[#792a48] to-[#461126] px-7 py-8 text-[#fff6e7]">
        <Pill size={25} />
        <h1 className="font-serif text-3xl leading-tight">Add your pharmacy card</h1>
      </header>
      <div className="space-y-5 p-7">
        <p className="text-sm leading-relaxed">Open this page on your iPhone and show the code to the pharmacy. After they confirm it, add your card from this same browser.</p>
        {code ? <>
          <p className="break-all font-mono text-xl tracking-wider" aria-label="Wallet pairing code">{code.match(/.{4}/g)?.join(" ")}</p>
          <a href="/api/pharmacy/customer-pass" className="flex min-h-12 items-center justify-center rounded-xl bg-[#651e35] px-4 text-sm font-semibold text-white">
            Add to Apple Wallet
          </a>
          <button type="button" disabled={busy} onClick={() => void getCode()} className="text-xs underline">Get a new code</button>
          <p className="text-xs">Your code expires after 10 minutes.</p>
        </> : <button type="button" disabled={busy} onClick={() => void getCode()}
          className="min-h-12 w-full rounded-xl bg-[#651e35] px-4 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Getting code…" : "Get Wallet code"}
        </button>}
        {error && <p role="alert" className="text-sm">{error}</p>}
      </div>
    </section>
  </main>;
}
