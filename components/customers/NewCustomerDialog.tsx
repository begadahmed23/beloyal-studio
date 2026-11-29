"use client";
import { PHARMACY_CONSENT_VERSION } from "@/lib/pharmacy/consent";
import StaffConsentFields, { noStaffConsent } from "@/components/pharmacy/StaffConsentFields";
import { phoneDigits } from "@/lib/business/phone-digits";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";

import { useRef, useState } from "react";
import {
  AlertCircle,
  Plus,
  UserPlus,
  X,
} from "lucide-react";

import { useCafeTheme } from "@/components/theme/CafeThemeProvider";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { ActionButton } from "@/components/ui/action-button";
import { Input } from "@/components/ui/input";

export default function NewCustomerDialog() {
  const { t } = useBeLoyalLanguage();
  const { theme, cafe, pharmacyEnabled, userRole } = useCafeTheme();
  const isBarbershop = cafe.businessType === "BARBERSHOP";
  const personLabel = isBarbershop ? "client" : "member";

  const [walletCode, setWalletCode] = useState("");
  const [walletPaired, setWalletPaired] = useState(false);
  const [consent, setConsent] = useState(noStaffConsent);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [instagram, setInstagram] = useState("");
  const [birthday, setBirthday] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const requestInFlight = useRef(false);

  function resetForm() {
    setWalletCode("");
    setWalletPaired(false);
    setName("");
    setPhone("");
    setInstagram("");
    setBirthday("");
    setConsent(noStaffConsent);
    setError("");
  }

  async function createMember() {
    if (requestInFlight.current) return;
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanInstagram = instagram
      .trim()
      .replace(/^@+/, "")
      .toLowerCase();

    setError("");

    if (!cleanName || !birthday) {
      setError(t("Please enter the name and birthday."));
      return;
    }

    if (!cleanPhone && !cleanInstagram) {
      setError(
        t("Please enter a phone number or Instagram username.")
      );
      return;
    }

    if (cleanPhone && !/^\d{11}$/.test(cleanPhone)) {
      setError(
        t("Phone number must contain exactly 11 digits.")
      );
      return;
    }

    if (
      cleanInstagram &&
      !/^[a-z0-9._]{1,30}$/.test(cleanInstagram)
    ) {
      setError(
        t("Please enter a valid Instagram username.")
      );
      return;
    }

    requestInFlight.current = true;
    try {
      setLoading(true);

      const response = await fetch("/api/customers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: cleanName,
          ...(cleanPhone ? { phone: cleanPhone } : {}),
          ...(cleanInstagram
            ? { instagram: cleanInstagram }
            : {}),
          birthday,
          ...(walletCode && { walletPairingCode: walletCode }),
          ...(pharmacyEnabled && userRole === "CAFE_ADMIN" && consent.processing && {
            pharmacyConsent: { version: PHARMACY_CONSENT_VERSION, processing: true, wallet: consent.wallet },
          }),
        }),
      });

      const responseText = await response.text();

      let data: { message?: string; appleWalletPaired?: boolean } = {};

      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error(
            "The server returned an invalid response."
          );
        }
      }

      if (!response.ok) {
        throw new Error(
          data.message || `Failed to create ${personLabel}.`
        );
      }

      resetForm();
      if (data.appleWalletPaired) setWalletPaired(true);
      else setOpen(false);

      window.dispatchEvent(
        new Event("members-updated")
      );
    } catch (error) {
      console.error(error);

      setError(
        error instanceof Error
          ? error.message
          : `Something went wrong while creating the ${personLabel}.`
      );
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  }

  const inputStyle = {
    borderColor: theme.inputBorder,
    backgroundColor: theme.inputBackground,
    color: theme.textPrimary,
    borderRadius: theme.radiusMedium,
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        className="flex h-11 w-full touch-manipulation items-center justify-center gap-2 px-5 text-sm font-semibold transition duration-150 active:opacity-80 hover:opacity-90 sm:w-auto"
        style={{
          backgroundColor: theme.accent,
          color: theme.buttonText,
          borderRadius: theme.radiusMedium,
        }}
      >
        <Plus size={18} />
        {t(isBarbershop ? "New Client" : "New Member")}
      </button>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (loading) {
            return;
          }

          setOpen(nextOpen);

          if (!nextOpen) {
            resetForm();
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="fixed bottom-2 left-2 top-auto z-50 flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-[28px] border p-0 shadow-[0_28px_90px_rgba(0,0,0,0.34)] sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[90vh] sm:w-[calc(100%-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.surface,
            color: theme.textPrimary,
          }}
        >
          <div
            className="shrink-0 px-4 pb-4 pt-3 sm:px-6 sm:pb-5 sm:pt-5"
            style={{
              background: `linear-gradient(145deg, ${theme.accentSoft}, ${theme.surface} 72%)`,
            }}
          >
            <div
              className="mx-auto mb-3 h-1 w-9 rounded-full opacity-70 sm:hidden"
              style={{ backgroundColor: theme.textMuted }}
            />

            <DialogHeader>
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.buttonText,
                      boxShadow: `0 10px 24px ${theme.accent}28`,
                    }}
                  >
                    <UserPlus size={18} />
                  </div>

                  <div className="min-w-0 text-start">
                    <DialogTitle
                      className="text-xl font-semibold tracking-[-0.025em] sm:text-2xl"
                      style={{ color: theme.textPrimary }}
                    >
                      {t(isBarbershop ? "New client" : "New member")}
                    </DialogTitle>
                    <p className="mt-1 text-sm" style={{ color: theme.textMuted }}>
                      Add them to {cafe.name}&apos;s loyalty program.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setOpen(false);
                  }}
                  disabled={loading}
                  aria-label={`Close new ${personLabel} dialog`}
                  className="flex h-9 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full border transition duration-150 active:opacity-80 hover:opacity-80 disabled:opacity-50"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.surface,
                    color: theme.textSecondary,
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </DialogHeader>
          </div>

          {walletPaired ? <div className="space-y-3 px-4 py-5 sm:px-6">
            <p className="font-semibold">Member created</p>
            <p className="text-sm text-muted-foreground">The member can now tap Add to Apple Wallet on their iPhone.</p>
            <button type="button" className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground" onClick={() => {
              resetForm();
              setOpen(false);
            }}>Done</button>
          </div> : <>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
            {error && (
              <div
                className="flex items-start gap-3 border px-4 py-3 text-sm"
                style={{
                  borderColor: `${theme.danger}45`,
                  backgroundColor: `${theme.danger}12`,
                  color: theme.danger,
                  borderRadius: theme.radiusMedium,
                }}
              >
                <AlertCircle
                  size={17}
                  className="mt-0.5 shrink-0"
                />

                <p role="alert">{t(error)}</p>
              </div>
            )}

            <div>
              <label htmlFor="new-member-name"
                className="mb-2 block text-sm font-medium"
                style={{
                  color: theme.textSecondary,
                }}
              >{t("Full name")}</label>

              <Input
                id="new-member-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);

                  if (error) {
                    setError("");
                  }
                }}
                placeholder="Ahmed Mohamed"
                autoComplete="name"
                disabled={loading}
                className="h-12 border text-base outline-none placeholder:opacity-50 focus-visible:ring-0 focus-visible:ring-offset-0"
                style={inputStyle}
              />
            </div>

            <div>
              <label htmlFor="new-member-phone"
                className="mb-2 block text-sm font-medium"
                style={{
                  color: theme.textSecondary,
                }}
              >{t("Phone number")}{" "}
                <span style={{ color: theme.textMuted }}>{t("(optional)")}</span>
              </label>

              <Input
                id="new-member-phone"
                value={phone}
                onChange={(event) => {
                  const digits = phoneDigits(event.target.value)
                    .slice(0, 11);

                  setPhone(digits);

                  if (error) {
                    setError("");
                  }
                }}
                type="tel"
                dir="ltr"
                inputMode="numeric"
                maxLength={11}
                placeholder="01012345678"
                autoComplete="tel"
                disabled={loading}
                className="h-12 border text-base outline-none placeholder:opacity-50 focus-visible:ring-0 focus-visible:ring-offset-0"
                style={inputStyle}
              />

              <div className="mt-2 flex items-center justify-between gap-3">
                <p
                  className="text-xs"
                  style={{
                    color: theme.textMuted,
                  }}
                >
                  Use phone or Instagram. Phone must contain exactly 11 digits.
                </p>

                <p
                  className="text-xs tabular-nums"
                  style={{
                    color:
                      phone.length === 11
                        ? theme.success
                        : theme.textMuted,
                  }}
                >
                  {phone.length}/11
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="new-member-instagram"
                className="mb-2 block text-sm font-medium"
                style={{
                  color: theme.textSecondary,
                }}
              >
                Instagram{" "}
                <span style={{ color: theme.textMuted }}>{t("(optional)")}</span>
              </label>

              <Input
                id="new-member-instagram"
                value={instagram}
                onChange={(event) => {
                  setInstagram(
                    event.target.value
                      .replace(/^@+/, "")
                      .slice(0, 30),
                  );

                  if (error) {
                    setError("");
                  }
                }}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="@username"
                dir="ltr"
                disabled={loading}
                className="h-12 border text-base outline-none placeholder:opacity-50 focus-visible:ring-0 focus-visible:ring-offset-0"
                style={inputStyle}
              />

              <p
                className="mt-2 text-xs"
                style={{
                  color: theme.textMuted,
                }}
              >
                You only need one contact method: phone or Instagram.
              </p>
            </div>

            <div>
              <label htmlFor="new-member-birthday"
                className="mb-2 block text-sm font-medium"
                style={{
                  color: theme.textSecondary,
                }}
              >{t("Birthday")}</label>

              <Input
                id="new-member-birthday"
                type="date"
                value={birthday}
                onChange={(event) => {
                  setBirthday(event.target.value);

                  if (error) {
                    setError("");
                  }
                }}
                disabled={loading}
                className="h-12 border text-base outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                style={inputStyle}
              />
            </div>

            {pharmacyEnabled && userRole === "CAFE_ADMIN" && <>
              <StaffConsentFields value={consent} onChange={setConsent} disabled={loading} />
              <div className="space-y-2">
                <label htmlFor="new-member-wallet-code" className="block text-sm font-medium">Apple Wallet code (optional)</label>
                <p className="text-xs text-muted-foreground">On the member’s iPhone, open <a href="/pharmacy/wallet" target="_blank" rel="noreferrer" className="underline">the Wallet setup page</a>. Enter the code shown on their phone.</p>
                <Input id="new-member-wallet-code" value={walletCode} disabled={loading} dir="ltr"
                  autoComplete="off" spellCheck={false} style={inputStyle}
                  onChange={event => setWalletCode(event.target.value.toLowerCase().replace(/[^a-f0-9]/g, "").slice(0, 16))} />
              </div>
            </>}
          </div>

          <div
            className="shrink-0 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-5"
            style={{
              backgroundColor: theme.surface,
              boxShadow: `0 -12px 28px ${theme.surface}F2`,
            }}
          >
            <ActionButton
              type="button"
              onClick={createMember}
              pending={loading}
              icon={<UserPlus size={17} />}
              className="flex h-12 w-full touch-manipulation items-center justify-center gap-2 text-sm font-semibold transition duration-150 active:opacity-80 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                backgroundColor: theme.accent,
                color: theme.buttonText,
                borderRadius: theme.radiusMedium,
                boxShadow: `0 10px 24px ${theme.accent}24`,
              }}
            >
              {isBarbershop ? t("Create client") : t("Create member")}
            </ActionButton>
          </div>
          </>}
        </DialogContent>
      </Dialog>
    </>
  );
}
