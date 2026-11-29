"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import MedicationChecklist, { useMedicationChecklist } from "./MedicationChecklist";

export default function PharmacyProfileDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { arabic } = useBeLoyalLanguage();
  const member = { id };
  const medication = useMedicationChecklist(member);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  async function save(method: "PATCH" | "DELETE") {
    if (busy || !medication.profile) return;
    setBusy(true);
    setError("");
    try {
      const body = method === "PATCH" ? { member, profile: medication.profile } : member;
      const response = await fetch("/api/pharmacy/profile", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error((await response.json()).message);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The medication profile could not be saved.");
    } finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain"
      overlayClassName="bg-black/45 supports-backdrop-filter:backdrop-blur-[10px]">
      <DialogHeader>
        <DialogTitle>{arabic ? "الأدوية الشهرية" : "Monthly medications"}</DialogTitle>
        <DialogDescription>{arabic ? "حدّث قائمة الأدوية المتكررة الخاصة بالعميل." : "Update the customer’s recurring medication list."}</DialogDescription>
      </DialogHeader>
      {medication.profile === null && <p className="text-sm text-muted-foreground">{arabic ? "لم يوافق العميل على تتبع الأدوية." : "This customer has no active medication consent."}</p>}
      <form onSubmit={event => { event.preventDefault(); void save("PATCH"); }}>
        <MedicationChecklist {...medication} member={member} busy={busy} editOnly />
        {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
        {medication.profile && <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" disabled={busy} onClick={() => setWithdrawing(!withdrawing)} className="min-h-11 text-sm text-destructive">
            {arabic ? "تسجيل سحب الموافقة" : "Record consent withdrawal"}
          </button>
          <button type="submit" disabled={busy || withdrawing} className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60">
            {arabic ? "حفظ القائمة" : "Save medication list"}
          </button>
        </div>}
        {withdrawing && <div className="mt-3 rounded-xl border border-destructive/30 p-3">
          <p className="text-sm">{arabic ? "سحب الموافقة يحذف قائمة الأدوية وسجل الأدوية غير المتوفرة ويوقف تحديثات الأدوية عبر المحفظة." : "Withdrawal deletes the medication list and missing-medication history and stops future medication Wallet updates."}</p>
          <button type="button" disabled={busy} onClick={() => void save("DELETE")} className="mt-2 min-h-10 text-sm font-semibold text-destructive">
            {arabic ? "تأكيد سحب الموافقة" : "Confirm withdrawal"}
          </button>
        </div>}
      </form>
    </DialogContent>
  </Dialog>;
}
