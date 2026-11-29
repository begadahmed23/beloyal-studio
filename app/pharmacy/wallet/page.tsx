"use client";

import { useState, useSyncExternalStore } from "react";
import { Pill } from "lucide-react";

const subscribeToClaim = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const readClaim = () => window.location.hash.slice(1);
const emptyClaim = () => "";

export default function PharmacyWalletClaim() {
  const claim = useSyncExternalStore(subscribeToClaim, readClaim, emptyClaim);
  const firstCard = Boolean(claim && new URLSearchParams(window.location.search).has("new"));
  const [submitted, setSubmitted] = useState(false);

  return <main className="grid min-h-dvh place-items-center bg-[#f3e7d8] p-5">
    <section className="w-full max-w-md overflow-hidden rounded-[30px] border border-[#ad864a]/50 bg-[#fff6e7] text-[#4b1628] shadow-[0_20px_70px_#51172b22]">
      <header className="flex items-center gap-4 bg-gradient-to-br from-[#792a48] to-[#461126] px-7 py-8 text-[#fff6e7]">
        <span className="grid size-12 shrink-0 place-items-center rounded-full border border-[#dbb77b] text-[#f2cf91]"><Pill size={25} /></span>
        <h1 className="font-serif text-3xl leading-tight">{firstCard ? "Add your pharmacy card" : "Replace your pharmacy card"}</h1>
      </header>
      <div className="space-y-5 p-7">
        <p className="text-sm leading-relaxed">{firstCard ? "Add this card to collect stamps. If you opt in to medication updates, your medications will appear on the same card in Pass Details. Medication names may appear on your lock screen." :
          "Add this verified card to Apple Wallet. It keeps your stamps and shows your medications and missing items in Pass Details. Once Wallet registers the replacement, your old card will be marked as replaced. You can remove the old card if Wallet still shows it. Medication names may appear on your lock screen."}</p>
        <form action="/api/pharmacy/customer-pass" method="post" onSubmit={() => setSubmitted(true)}>
          <input type="hidden" name="claim" value={claim} />
          <button type="submit" disabled={submitted || !/^[a-f0-9]{64}$/.test(claim)}
            className="min-h-12 w-full rounded-xl bg-[#651e35] px-4 text-sm font-semibold text-white disabled:opacity-50">
            {submitted ? "Opening Wallet pass…" : "Open Apple Wallet pass"}
          </button>
        </form>
        {submitted && <p role="status" className="text-xs">If Safari downloaded the pass, open it from Downloads and tap Add.</p>}
      </div>
    </section>
  </main>;
}
