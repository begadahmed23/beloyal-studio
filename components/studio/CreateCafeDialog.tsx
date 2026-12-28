"use client";
import { initialMilestone, MilestoneFields, milestonePayload } from "@/components/studio/MilestoneFields";
import { NumericInput } from "@/components/settings/NumericInput";

import { FormEvent, useState } from "react";
import {
  CheckCircle2,
  Coffee,
  Eye,
  EyeOff,
  LoaderCircle,
  Plus,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { isStrongPassword, passwordLength, passwordRequirements } from "@/lib/auth/password-policy";
import { businessTypeLabels, getBusinessTerminology } from "@/lib/business/terminology";
import { matchesOjaPreset } from "@/lib/hybrid/preset";
import ThemeGallery from "@/components/theme/ThemeGallery";
import { branchQuote, fireyNashBrand, isFireyNashName, restaurantCategories } from "@/lib/business/points";
import { DEFAULT_DASHBOARD_THEME, isRestaurantPalette } from "@/lib/cafe-theme";

import BusinessTypeSelector from "./BusinessTypeSelector";
import type { BusinessType } from "./studio-types";

type Props = {
  onCreated: () => void;
};

const inputClassName =
  "h-12 w-full rounded-xl border border-black/[0.09] bg-white px-4 text-sm text-[#202124] outline-none transition placeholder:text-[#A0A1A6] hover:border-black/[0.15] focus:border-[#8B8F96] focus:ring-4 focus:ring-black/[0.035] disabled:cursor-not-allowed disabled:bg-[#F1F1F3] disabled:opacity-70";

export default function CreateCafeDialog({
  onCreated,
}: Props) {
  const [open, setOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  const [businessType, setBusinessType] =
    useState<BusinessType>("CAFE");
  const [cafeName, setCafeName] = useState("");
  const [slug, setSlug] = useState("");
  const [storeLimit, setStoreLimit] = useState("1");
  const [branches, setBranches] = useState<string[]>([]);
  const [cashiersPerBranch, setCashiersPerBranch] = useState("5");
  const [accountName, setAccountName] = useState("");
  const [rewardName, setRewardName] =
    useState("Free Drink");
  const [rule,setRule] = useState(initialMilestone);
  const [rewardTarget, setRewardTarget] =
    useState("7");
  const [loyaltyMode, setLoyaltyMode] = useState<"STAMPS" | "POINTS" | "HYBRID">("STAMPS");
  const [restaurantCategory, setRestaurantCategory] = useState<keyof typeof restaurantCategories>("OTHER");
  const [pointsPerHundred, setRate] = useState("10");
  const [billingPeriod, setBillingPeriod] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [monthlyPrice, setMonthlyPrice] = useState<string | null>(null);
  const [theme, setTheme] =
    useState<string>(DEFAULT_DASHBOARD_THEME);

  const terminology =
    getBusinessTerminology(businessType);
  const businessLabel = businessTypeLabels[businessType];
  const ojaPreset = matchesOjaPreset(businessType, loyaltyMode, cafeName);
  const pharmacy = businessType === "PHARMACY";
  const firey = businessType === "RESTAURANT" && isFireyNashName(cafeName);

  function applyFireyDefaults() {
    setSlug(fireyNashBrand.slug);
    setStoreLimit(current => String(Math.max(Number(current) || 1, fireyNashBrand.branches.length)));
    setLoyaltyMode("POINTS");
    setRestaurantCategory("FRIED_CHICKEN");
    setTheme("RED_ORANGE_DARK");
  }

  function resetForm() {
    setBusinessType("CAFE");
    setCafeName("");
    setSlug("");
    setStoreLimit("1");
    setBranches([]);
    setCashiersPerBranch("5");
    setAccountName("");
    setRewardName("Free Drink");
    setRule(initialMilestone);
    setRewardTarget("7");
    setMonthlyPrice(null);
    setLoyaltyMode("STAMPS");
    setRestaurantCategory("OTHER");
    setRate("10");
    setBillingPeriod("MONTHLY");
    setTheme(DEFAULT_DASHBOARD_THEME);
    setError("");
    setSuccess(false);
    setShowPassword(false);
  }

  function handleBusinessTypeChange(
    nextBusinessType: BusinessType,
  ) {
    const nextTerminology =
      getBusinessTerminology(nextBusinessType);

    setRule(initialMilestone);
    setBusinessType(nextBusinessType);
    if (nextBusinessType === "PHARMACY" && Number(storeLimit) > 50) setStoreLimit("1");
    setLoyaltyMode(nextBusinessType === "PILATES" ? "HYBRID" : (nextBusinessType === "RESTAURANT" || nextBusinessType === "WOMENS_SALON") ? "POINTS" : "STAMPS");
    if (nextBusinessType === "RESTAURANT" && isFireyNashName(cafeName)) applyFireyDefaults();
    else if (nextBusinessType === "RESTAURANT") setTheme("RED_ORANGE_LIGHT");
    else if (nextBusinessType === "WOMENS_SALON") setTheme("ROSE_GOLD");
    else if (isRestaurantPalette(theme) || theme === "ROSE_GOLD") setTheme(DEFAULT_DASHBOARD_THEME);
    setRewardName(nextTerminology.defaultRewardName);
    setRewardTarget(
      nextBusinessType === "BARBERSHOP" ? "3" : "7",
    );
  }

  function generateSlug(value: string) {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function handleCafeNameChange(value: string) {
    setCafeName(value);

    if (businessType === "RESTAURANT" && isFireyNashName(value)) {
      if (!firey) applyFireyDefaults();
      return;
    }
    if (!slug || slug === generateSlug(cafeName) || firey) {
      setSlug(generateSlug(value));
    }
  }

  async function createCafe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) {
      return;
    }

    // Autofill can change the DOM fields without firing a React change event.
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");
    const confirmation = String(fields.get("confirmPassword") ?? "");

    if (!isStrongPassword(password)) {
      setError(passwordRequirements);
      return;
    }

    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      setSuccess(false);

      const response = await fetch("/api/studio/cafes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          businessType, loyaltyMode, restaurantCategory, pointsPerHundred, billingPeriod,
          cafeName,
          slug,
          storeLimit: Number(storeLimit),
          ...(pharmacy && { pharmacy: {
            branches: Array.from({ length: Number(storeLimit) }, (_, index) => branches[index] ?? ""),
            cashiersPerBranch: Number(cashiersPerBranch),
          } }),
          ownerName: accountName,
          email,
          password,
          rewardName,
          ...(loyaltyMode === "STAMPS" && milestonePayload(rule)),
          rewardTarget: Number(rewardTarget) + (pharmacy || (rule.enabled && loyaltyMode==="STAMPS") ? 1 : 0),
          ...(monthlyPrice !== null && monthlyPrice !== "" && { monthlyPrice: Number(monthlyPrice) }),
          theme,
        }),
      });

      const responseText = await response.text();

      let data: {
        message?: string;
      } = {};

      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch {
          data = {};
        }
      }

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to create business."
        );
      }

      setSuccess(true);
      onCreated();

      window.setTimeout(() => {
        setOpen(false);
        resetForm();
      }, 1200);
    } catch (error) {
      console.error(error);

      setError(
        error instanceof Error
          ? error.message
          : "Failed to create business."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);

        if (!nextOpen && !loading) {
          resetForm();
        }
      }}
    >
      <DialogTrigger
        className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#C8CBD0] bg-gradient-to-b from-white to-[#E9EAEC] px-5 text-sm font-semibold text-[#202124] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_5px_14px_rgba(15,23,42,0.08)] transition pointer-fine:motion-safe:hover:-translate-y-0.5 hover:border-[#B5B8BE] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_8px_20px_rgba(15,23,42,0.11)]"
      >
        <Plus size={17} />
        Create Business
      </DialogTrigger>

      <DialogContent className="max-h-[92dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-[28px] border border-black/[0.08] bg-[#F7F7F8] p-0 text-[#202124] shadow-[0_32px_100px_rgba(15,23,42,0.22)]">
        <DialogHeader className="relative overflow-hidden border-b border-black/[0.07] bg-white px-6 py-6 text-left sm:px-8">
          <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-[#DDE0E5]/60 blur-3xl" />

          <div className="relative flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-black/[0.08] bg-gradient-to-br from-white via-[#ECEEF1] to-[#C9CDD3] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_8px_18px_rgba(15,23,42,0.08)]">
              <Plus size={19} />
            </div>

            <div>
              <DialogTitle className="text-xl font-semibold tracking-[-0.03em] text-[#171719]">
                Create a new business
              </DialogTitle>

              <DialogDescription className="mt-1.5 max-w-xl text-sm leading-6 text-[#74747B]">
                Set up the workspace, owner account,
                loyalty program, and 14-day free trial.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form
          method="post"
          onSubmit={createCafe}
          autoComplete="off"
          className="space-y-5 p-5 sm:p-7"
        >
          <section className="rounded-2xl border border-black/[0.07] bg-white p-5 shadow-[0_8px_24px_rgba(15,23,42,0.035)] sm:p-6">
            <p className="text-sm font-semibold text-[#252528]">
              Business type
            </p>
            <p className="mt-1 text-xs text-[#898990]">
              Controls the dashboard, wording, and loyalty defaults.
            </p>

            <div className="mt-4">
              <BusinessTypeSelector
                value={businessType}
                onChange={handleBusinessTypeChange}
                disabled={loading}
              />
            </div>
          </section>

          <section className="rounded-2xl border border-black/[0.07] bg-white p-5 shadow-[0_8px_24px_rgba(15,23,42,0.035)] sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0F1F3] text-[#565960]">
                <Coffee size={17} />
              </div>

              <div>
                <p className="text-sm font-semibold text-[#252528]">
                  {businessLabel} information
                </p>
                <p className="mt-0.5 text-xs text-[#898990]">
                  Identity and public workspace address
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-[#48484D]">
                  {businessLabel} name
                </label>

                <input
                  value={cafeName}
                  onChange={(event) =>
                    handleCafeNameChange(event.target.value)
                  }
                  placeholder={
                    businessType === "WOMENS_SALON" ? "The Beauty Salon" : businessType === "BARBERSHOP" ? "The Barber Club"
                      : businessType === "CAFE" ? "Coffee Lab" : "Business name"
                  }
                  required
                  disabled={loading}
                  className={inputClassName}
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-[#48484D]">
                  Slug
                </label>

                <input
                  value={slug}
                  readOnly={firey}
                  onChange={(event) =>
                    setSlug(
                      generateSlug(event.target.value)
                    )
                  }
                  placeholder="coffee-lab"
                  required
                  disabled={loading}
                  className={inputClassName}
                />

                <p className="mt-2 text-xs text-[#929298]">
                  Used in the business&apos;s unique web address.
                </p>
              </div>
              <div>
                <label htmlFor="studio-store-limit" className="mb-2 block text-sm font-medium text-[#48484D]">
                  Number of stores
                </label>
                <NumericInput id="studio-store-limit"  min={firey ? fireyNashBrand.branches.length : 1} max={pharmacy ? 50 : 2147483647} step={1}
                  value={storeLimit} onValue={next => setStoreLimit(next)} required
                  disabled={loading} className={inputClassName} />
                <p className="mt-2 text-xs text-[#686871]">{firey ? "سيدي جابر and النقل والهندسة are added with the Firey Nash logo and flame card." : "Each branch has its own signup QR."}</p>
              </div>
              {pharmacy && <>
                <label className="text-sm">Cashier accounts per branch
                  <NumericInput  min={1} max={5} required value={cashiersPerBranch}
                    onValue={next => setCashiersPerBranch(next)} className={inputClassName} />
                </label>
                {Array.from({ length: Math.max(0, Math.min(Number(storeLimit) || 0, 50)) }, (_, index) =>
                  <label key={index} className="text-sm">Branch {index + 1} name
                    <input dir="auto" required maxLength={80} className={inputClassName} value={branches[index] ?? ""}
                      onChange={event => {
                        const name = event.target.value;
                        setBranches(current => Object.assign([...current], { [index]: name }));
                      }} />
                  </label>
                )}
              </>}
            </div>
          </section>

          <section className="rounded-2xl border border-black/[0.07] bg-white p-5 shadow-[0_8px_24px_rgba(15,23,42,0.035)] sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0F1F3] text-[#565960]">
                <UserRound size={17} />
              </div>

              <div>
                <p className="text-sm font-semibold text-[#252528]">
                  Owner login
                </p>
                <p className="mt-0.5 text-xs text-[#898990]">
                  Credentials for the business dashboard
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-[#48484D]">
                  Account name
                </label>

                <input
                  value={accountName}
                  onChange={(event) =>
                    setAccountName(event.target.value)
                  }
                  autoComplete="off"
                  required
                  disabled={loading}
                  className={inputClassName}
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-[#48484D]">
                  Email
                </label>

                <input
                  type="email"
                  name="email"
                  autoComplete="off"
                  required
                  disabled={loading}
                  className={inputClassName}
                />
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="studio-owner-password" className="mb-2 block text-sm font-medium text-[#48484D]">
                Temporary password
              </label>

              <div className="relative">
                <input
                  type={
                    showPassword ? "text" : "password"
                  }
                  id="studio-owner-password"
                  name="password"
                  autoComplete="new-password"
                  minLength={passwordLength.minPasswordLength}
                  required
                  disabled={loading}
                  className={`${inputClassName} pr-12`}
                />

                <button
                  type="button"
                  onClick={() =>
                    setShowPassword((value) => !value)
                  }
                  disabled={loading}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8B8B91] transition hover:text-[#202124] disabled:opacity-50"
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                >
                  {showPassword ? (
                    <EyeOff size={18} />
                  ) : (
                    <Eye size={18} />
                  )}
                </button>
              </div>

              <label className="mt-3 block text-sm font-medium text-[#48484D]">
                Confirm temporary password
                <input
                  className={`mt-2 ${inputClassName}`}
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={passwordLength.minPasswordLength}
                  required
                  disabled={loading}
                />
              </label>

              <p className="mt-2 flex items-center gap-1.5 text-xs text-[#929298]">
                <ShieldCheck size={13} />
                {passwordRequirements}
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-black/[0.07] bg-white p-5 shadow-[0_8px_24px_rgba(15,23,42,0.035)] sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0F1F3] text-[#565960]">
                <Sparkles size={17} />
              </div>

              <div>
                <p className="text-sm font-semibold text-[#252528]">
                  Loyalty and subscription
                </p>
                <p className="mt-0.5 text-xs text-[#898990]">
                  Reward rules, theme, and monthly pricing
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm">Loyalty mode
                <select className={inputClassName} value={loyaltyMode} disabled={firey || pharmacy} onChange={event => setLoyaltyMode(event.target.value as typeof loyaltyMode)}>
                  <option value="STAMPS">Stamps</option><option value="POINTS">Points</option>{!pharmacy && !firey && <option value="HYBRID">Hybrid</option>}
                </select>
              </label>
              {businessType === "RESTAURANT" && <label className="text-sm">Food category
                <select className={inputClassName} value={restaurantCategory} disabled={firey} onChange={event => {
                  const category = event.target.value as keyof typeof restaurantCategories;
                  setRestaurantCategory(category);
                  setRewardName(restaurantCategories[category].reward);
                }}>
                  {Object.entries(restaurantCategories).map(([value, item]) => <option key={value} value={value}>{item.en} · {item.ar}</option>)}
                </select>
              </label>}
              {businessType === "WOMENS_SALON" && <button type="button" className="rounded-xl bg-[#522938] p-3 text-[#ffda9f]" onClick={() => {
                setCafeName("Rony El Soury"); setSlug("rony-el-soury");
                setTheme("ROSE_GOLD"); setLoyaltyMode("POINTS");
              }}>Apply Rony El Soury branding</button>}
              {businessType==="OTHER" && <button type="button" className="rounded-xl bg-black p-3 text-[#f4d98c]" onClick={()=>{
                setCafeName("LUXURIOUS PHONE EXPRESS®"); setSlug("luxurious-phone"); setTheme("BLACK_GOLD");
                setLoyaltyMode("STAMPS"); setStoreLimit("1");
                setRewardName("Free 5-piece accessories bundle"); setRewardTarget("10");
                setRule({enabled:true,at:"5",label:"🎁",reward:"Free phone case"});
              }}>Apply LUXURIOUS PHONE rewards</button>}
              {businessType==="BARBERSHOP" && <button type="button" className="rounded-xl bg-black p-3 text-[#f4d98c]" onClick={()=>{
                setCafeName("CUT N’ SHAVE – Gentlemen’s Barbershop"); setSlug("cut-n-shave");
                setTheme("BLACK_GOLD"); setLoyaltyMode("STAMPS"); setStoreLimit("1");
                setRewardName("Free Express Facial · 15 JOD"); setRewardTarget("10");
                setRule({...initialMilestone,enabled:true});
              }}>Apply CUT N’ SHAVE preset</button>}
              {loyaltyMode === "POINTS" && <label className="text-sm">Points per 100 EGP
                <input className={inputClassName} inputMode="decimal" required value={pointsPerHundred} onChange={event => setRate(event.target.value)} />
              </label>}
              {loyaltyMode === "STAMPS" && <div>
                <label className="mb-2 block text-sm font-medium text-[#48484D]">
                  Reward name
                </label>

                <input
                  value={rewardName}
                  onChange={(event) =>
                    setRewardName(event.target.value)
                  }
                  placeholder={terminology.defaultRewardName}
                  required
                  disabled={loading}
                  className={inputClassName}
                />
              </div>}

              {loyaltyMode === "STAMPS" && <div>
                <label className="mb-2 block text-sm font-medium text-[#48484D]">
                  {pharmacy || rule.enabled ? "Stamp target" : "Reward visit"}
                </label>

                <NumericInput
                  min={pharmacy ? 1 : 2}
                  max={pharmacy || rule.enabled ? 29 : 30}
                  value={rewardTarget}
                  onValue={next =>
                    setRewardTarget(next)
                  }
                  required
                  disabled={loading}
                  className={inputClassName}
                />
                <p className="mt-1.5 text-sm text-[#626267]">
                  {pharmacy || rule.enabled ? "The reward unlocks after this many stamps." : "A target of 7 means 6 paid visits, then the reward on visit 7."}
                </p>
              </div>}
              {loyaltyMode==="STAMPS" && <MilestoneFields rule={rule} setRule={setRule} target={Number(rewardTarget)}/>}
              <label className="text-sm">Quote period
                <select className={inputClassName} value={billingPeriod} onChange={event => setBillingPeriod(event.target.value === "YEARLY" ? "YEARLY" : "MONTHLY")}>
                  <option value="MONTHLY">Monthly</option><option value="YEARLY">Yearly</option>
                </select>
                <span className="mt-2 block font-medium">{branchQuote(Number(storeLimit) || 0, billingPeriod).toLocaleString()} EGP / {billingPeriod === "YEARLY" ? "year" : "month"}</span>
              </label>
              <div>
                <label className="mb-2 block text-sm font-medium text-[#48484D]">
                  Monthly price override
                </label>

                <div className="relative">
                  <NumericInput
                    min={0}
                    value={monthlyPrice ?? ""}
                    placeholder={String(branchQuote(Number(storeLimit) || 0, "MONTHLY"))}
                    onValue={next =>
                      setMonthlyPrice(next)
                    }
                    disabled={loading}
                    className={`${inputClassName} pr-16`}
                  />

                  <span className="absolute right-4 top-1/2 -translate-y-1/2 rounded-md bg-[#F0F1F3] px-2 py-1 text-[10px] font-semibold text-[#73747A]">
                    EGP
                  </span>
                </div>
              </div>

            </div>
            {ojaPreset ? (
              <div role="status" className="mt-5 rounded-2xl bg-[#FFFFEB] p-4 text-sm text-[#304C3F]">
                <strong>OJA Pilates included</strong>
                <p>Standard and Gold cards, 6 packages, stamps, rewards and bonuses will be set up automatically. Edit them anytime in Hybrid settings.</p>
              </div>
            ) : <div className="mt-5">
              <p className="mb-2 text-sm font-medium text-[#48484D]">Dashboard theme</p>
              {pharmacy ? <p className="text-sm text-[#686871]">Burgundy, cream and gold</p> : <ThemeGallery slug={slug} businessType={businessType} value={theme} onChange={setTheme} disabled={loading} />}
            </div>}

            <div className="mt-5 flex items-start gap-3 rounded-xl border border-black/[0.06] bg-gradient-to-r from-[#F4F5F6] to-[#FAFAFB] px-4 py-3.5">
              <CheckCircle2
                size={17}
                className="mt-0.5 shrink-0 text-[#62656B]"
              />
              <div>
                <p className="text-sm font-medium text-[#3F4044]">
                  14-day free trial included
                </p>
                <p className="mt-1 text-xs leading-5 text-[#85868C]">
                  The business starts in trial status. Its monthly
                  price is saved for subscription management.
                </p>
              </div>
            </div>
          </section>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
            >
              <CheckCircle2 size={18} />
              Business created successfully.
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-black/[0.07] pt-5 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={loading}
              className="h-11 rounded-xl border border-black/[0.09] bg-white px-5 text-sm font-medium text-[#55565B] transition hover:border-black/[0.16] hover:bg-[#F5F5F6] disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={loading || success}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#BFC2C7] bg-gradient-to-b from-[#303237] to-[#191A1D] px-5 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_7px_16px_rgba(15,23,42,0.14)] transition pointer-fine:motion-safe:hover:-translate-y-0.5 hover:from-[#3B3D42] hover:to-[#202125] disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <LoaderCircle
                    size={17}
                    className="animate-spin"
                  />
                  Creating...
                </>
              ) : (
                <>
                  <Plus size={17} />
                  Create Business
                </>
              )}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
