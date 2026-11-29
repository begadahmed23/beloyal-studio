"use client";

import { useEffect, useState } from "react";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import type { PharmacyVisitInput } from "@/lib/pharmacy/input";

export type PharmacyMember = { id: string } | { token: string };
type Profile = Omit<PharmacyVisitInput, "requestId">;
type Checklist = Profile | null | undefined;

export function useMedicationChecklist(member?: PharmacyMember) {
  const [profile, setProfile] = useState<Checklist>(undefined);
  const [error, setError] = useState("");
  const [identityVerified, setIdentityVerified] = useState(false);
  const [canIssuePass, setCanIssuePass] = useState(false);
  const [canRecordConsent, setCanRecordConsent] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const id = member && "id" in member ? member.id : undefined;
  const token = member && "token" in member ? member.token : undefined;

  useEffect(() => {
    if (!id && !token) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/pharmacy/profile", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, token }), signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message);
        if (controller.signal.aborted) return;
        setProfile(body.profile && {
          revision: body.profile.revision,
          medications: body.profile.medications.map((item: { id: string; name: string }) => ({ ...item, supplied: false })),
        });
        setIdentityVerified(body.profile?.identityVerified === true);
        setCanIssuePass(body.canIssuePass);
        setCanRecordConsent(body.canRecordConsent);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load the medication list.");
      }
    })();
    return () => controller.abort();
  }, [id, token]);

  return { profile, setProfile, error, canIssuePass, requestId, identityVerified, canRecordConsent };
}

export default function MedicationChecklist({ profile, setProfile, error, busy, canIssuePass, member, identityVerified, editOnly = false }: {
  profile: Checklist;
  setProfile: (profile: Checklist) => void;
  error: string;
  busy: boolean;
  canIssuePass: boolean;
  identityVerified: boolean;
  member: PharmacyMember;
  editOnly?: boolean;
}) {
  const { arabic } = useBeLoyalLanguage();
  const [code, setCode] = useState("");
  const [paired, setPaired] = useState(false);
  const [issueError, setIssueError] = useState("");
  const [issuing, setIssuing] = useState(false);
  if (error) return <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>;
  if (profile === undefined) return <p role="status" className="mb-4 h-10 animate-pulse rounded-xl bg-muted p-2 text-sm">{arabic ? "جارٍ تحميل الأدوية…" : "Loading medications…"}</p>;

  async function createClaim() {
    setIssuing(true);
    setIssueError("");
    try {
      const response = await fetch("/api/pharmacy/customer-pass", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ member, code }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      setPaired(true);
    } catch (failure) {
      setIssueError(failure instanceof Error ? failure.message : "Could not pair the Wallet card.");
    } finally { setIssuing(false); }
  }

  const walletSetup = canIssuePass ? <div className="space-y-2 border-t border-border pt-2">
    {paired ? <p role="status" className="text-sm">{arabic ? "يمكن للعميل الآن إضافة البطاقة من هاتفه." : "The member can now add the card from their iPhone."}</p> : <>
      <p className="text-xs text-muted-foreground">{arabic ? "افتح صفحة المحفظة على آيفون العميل وأدخل الرمز الظاهر على هاتفه." : "Open the Wallet setup page on the member’s iPhone and enter the code shown on their phone."}{" "}
        <a href="/pharmacy/wallet" target="_blank" rel="noreferrer" className="underline">{arabic ? "صفحة المحفظة" : "Wallet setup page"}</a>
      </p>
      <input aria-label={arabic ? "رمز المحفظة" : "Apple Wallet code"} value={code} autoComplete="off" dir="ltr" spellCheck={false}
        onChange={event => setCode(event.target.value.toLowerCase().replace(/[^a-f0-9]/g, "").slice(0, 16))}
        className="w-full rounded-md border border-input p-2 text-base" />
      <button type="button" className="min-h-10 text-sm font-medium text-primary underline" disabled={issuing || code.length !== 16}
        onClick={() => void createClaim()}>{arabic ? "ربط بطاقة Apple Wallet" : "Pair Apple Wallet card"}</button>
    </>}
    {issueError && <p role="alert" className="text-xs text-destructive">{issueError}</p>}
  </div> : null;
  if (profile === null) return walletSetup;

  return <fieldset disabled={busy} className="mb-5 space-y-3 rounded-xl border border-border p-3">
    <legend className="px-1 text-sm font-semibold">{arabic ? "الأدوية الشهرية" : "Monthly medications"}</legend>
    {!editOnly && <p className="text-xs text-muted-foreground">{arabic ? "حدّد الأدوية التي تم صرفها. ستُسجّل الأدوية الأخرى كغير متوفرة." : "Check the medications supplied today. Unchecked medications will be recorded as missing."}</p>}
    {profile.medications.map((item, index) => (
      <div key={index} className="flex flex-wrap items-center gap-2">
        <input dir="auto" required maxLength={120} value={item.name}
          aria-label={arabic ? `اسم الدواء ${index + 1}` : `Medication ${index + 1} name`}
          onChange={event => setProfile({ ...profile, medications: profile.medications.map((row, position) => position === index ? { ...row, name: event.target.value } : row) })}
          className="min-h-10 min-w-28 flex-1 rounded-lg border border-input px-2 text-base"
          placeholder={arabic ? "اسم الدواء" : "Medication name"} />
        {!editOnly && <label className="flex min-h-10 items-center gap-1.5 text-xs">
          <input type="checkbox" checked={item.supplied} aria-label={`${arabic ? "تم صرف" : "Supplied"} ${item.name || index + 1}`}
            onChange={event => setProfile({ ...profile, medications: profile.medications.map((row, position) => position === index ? { ...row, supplied: event.target.checked } : row) })} />
          {arabic ? "تم الصرف" : "Supplied"}
        </label>}
        <button type="button" className="min-h-10 px-1 text-xs text-destructive" onClick={() => setProfile({ ...profile, medications: profile.medications.filter((_, position) => position !== index) })}>
          {arabic ? "إزالة" : "Remove"}
        </button>
      </div>
    ))}
    {profile.medications.length < 24 && <button type="button" className="min-h-10 rounded-lg border border-border px-3 text-sm font-medium"
      onClick={() => setProfile({ ...profile, medications: [...profile.medications, { name: "", supplied: false }] })}>
      {arabic ? "إضافة دواء" : "Add medication"}
    </button>}
    {!identityVerified && profile.medications.length > 0 && <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5 size-4" required checked={profile.identityConfirmed === true}
        onChange={event => setProfile({ ...profile, identityConfirmed: event.target.checked ? true : undefined })} />
      <span>{arabic ? "تحققت شخصيًا من هوية العميل وأكّد موافقته على تسجيل الأدوية." : "I verified the customer’s identity, confirmed their consent, and checked that they control their verified Wallet card if they already added it."}</span>
    </label>}
    {walletSetup}
  </fieldset>;
}
