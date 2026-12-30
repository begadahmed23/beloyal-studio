"use client";

import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { DirectoryMember } from "./PointsMemberDirectory";

export default function DeleteSalonMember({ member, onCancel, onDeleted }: {
  member: DirectoryMember;
  onCancel: () => void;
  onDeleted: () => void;
}) {
  const { arabic } = useBeLoyalLanguage();
  const copy = (en: string, ar: string) => arabic ? ar : en;
  const working = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (working.current) return;
    working.current = true;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/customers/${encodeURIComponent(member.id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberNumber: member.memberNumber, updatedAt: member.updatedAt }),
      });
      if (response.ok && (await response.json()).success) {
        onDeleted();
        return;
      }
      setError(response.status === 403 ? copy("You can’t delete this customer.", "معندكش صلاحية لحذف العميل ده.")
        : response.status === 409 || response.status === 404 ? copy("The record changed. Close and refresh the list.", "بيانات العميل اتغيّرت. اقفل النافذة وحدّث القائمة.")
        : copy("Could not delete the customer. Refresh the list.", "تعذّر حذف العميل. حدّث القائمة."));
    } catch {
      setError(copy("Could not verify deletion. Refresh the list.", "تعذّر التأكد من الحذف. حدّث القائمة."));
    } finally {
      working.current = false;
      setPending(false);
    }
  }

  return <Dialog open onOpenChange={open => { if (!open && !working.current) onCancel(); }}>
    <DialogContent showCloseButton={false} className="gap-4">
      <DialogTitle className="flex items-center gap-2 text-xl"><Trash2 size={20} aria-hidden="true" />
        {copy("Delete customer?", "حذف العميل؟")}
      </DialogTitle>
      <div className="min-w-0 space-y-1 rounded-xl bg-secondary p-3">
        <bdi className="block wrap-anywhere text-base font-semibold">{member.name}</bdi>
        <p>{copy("Membership number", "رقم العضوية")} <bdi>{member.memberNumber}</bdi></p>
        <p>{copy("Balance", "الرصيد")} <bdi>{member.pointsBalance}</bdi> {copy("points", "نقطة")}</p>
      </div>
      <DialogDescription className="leading-6">
        {copy("The profile and points will be deleted permanently. The card will stop working. Sales and refunds will stay in your reports.",
          "بيانات العميل ونقاطه هتتحذف نهائيًا والكارت هيقف. المبيعات والمبالغ المستردة هتفضل في التقارير.")}
      </DialogDescription>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={onCancel} className="min-h-12 flex-1 rounded-xl border border-border font-semibold">{copy("Cancel", "إلغاء")}</button>
        <button type="button" disabled={pending || !!error} onClick={remove} className="min-h-12 flex-1 rounded-xl bg-red-700 px-2 font-semibold text-white disabled:opacity-50">
          {pending ? copy("Deleting…", "جارٍ الحذف…") : copy("Delete permanently", "تأكيد الحذف النهائي")}
        </button>
      </div>
    </DialogContent>
  </Dialog>;
}
