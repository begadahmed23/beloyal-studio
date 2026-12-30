"use client";

import { currency } from "@/lib/business/jordan";
import { isStrongPassword, passwordRequirements } from "@/lib/auth/password-policy";
import {
  Eye, EyeOff,
  Activity,
  CheckCircle2,
  LoaderCircle,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { useOptionalCafeTheme } from "@/components/theme/CafeThemeProvider";

type Role = "CAFE_ADMIN" | "CASHIER";

type Location = { id: string; name: string };

type Staff = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isEnabled: boolean;
  createdAt: string;
  lastActivityAt: string | null;
  activityCount: number;
  isCurrentUser: boolean;
  location?: Location | null;
};

type ActivityRow = {
  id: string;
  type: "ADD" | "REDEEM" | "BIRTHDAY_REDEEM" | "PURCHASE" | "REDEMPTION" | "REFUND" | "REFERRAL";
  delta?: string;
  balanceAfter?: string;
  description: string | null;
  purchaseAmount?: number | null;
  location?: { name: string } | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
  } | null;
  customer: {
    id: string;
    name: string;
    memberNumber: string;
  } | null;
};

type ResponseData = {
  staff: Staff[];
  locations?: Location[];
  activityLocations?: Location[];
  activity: ActivityRow[];
  activityLoaded?: boolean;
  activityLimit?: number;
};

type Props = {
  endpoint: string;
  canCreateAdmins?: boolean;
  title?: string;
};

function formatDateTime(value: string | null) {
  if (!value) return "No activity yet";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "No activity yet";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function StaffPasswordInput({ className, ...props }: React.ComponentPropsWithRef<"input">) {
  const { arabic } = useBeLoyalLanguage();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  const label = visible ? (arabic ? "إخفاء كلمة المرور" : "Hide password")
    : (arabic ? "إظهار كلمة المرور" : "Show password");
  return (
    <div className="relative min-w-0" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setVisible(false);
    }}>
      <input {...props} type={visible ? "text" : "password"} autoComplete="new-password"
        spellCheck={false} autoCapitalize="none" autoCorrect="off"
        className={`w-full min-w-0 ps-3 pe-12 ${className ?? ""}`} />
      <button type="button" title={label} aria-label={label}
        onMouseDown={event => event.preventDefault()}
        onClick={event => {
          if (!event.currentTarget.parentElement?.contains(document.activeElement)) event.currentTarget.focus();
          setVisible(value => !value);
        }}
        className="absolute inset-y-0 end-0 grid w-11 place-items-center rounded-lg focus-visible:outline-2"
        style={{color:props.style?.color ?? "#44444A"}}>
        <Icon size={19} aria-hidden="true" />
      </button>
    </div>
  );
}

export default function StaffManagementPanel({
  endpoint,
  canCreateAdmins = false,
  title = "Staff & activity",
}: Props) {
  const { t, arabic } = useBeLoyalLanguage();
  const cafeTheme = useOptionalCafeTheme();
  const owner = endpoint === "/api/cafe/staff";
  const points = owner && cafeTheme?.cafe.loyaltyMode === "POINTS";
  const unit = cafeTheme?.cafe.slug === "firey-nash" ? "Flames" : "points";
  const [branch, setBranch] = useState("ALL");
  const [activityError, setActivityError] = useState("");
  const [revision, setRevision] = useState(0);
  const themed = Boolean(cafeTheme);
  const theme = cafeTheme?.theme;

  const [data, setData] =
    useState<ResponseData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, askDelete] = useState<Staff|null>(null);
  const [busyId, setBusyId] =
    useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [name, setName] = useState("");
  const [locationId, setLocationId] = useState("");
  const locations = data?.locations ?? [];
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const confirmationField = useRef<HTMLInputElement>(null);
  const [passwordVersion, setPasswordVersion] = useState(0);
  const [role, setRole] =
    useState<Role>("CASHIER");
  const selectingCashier = !canCreateAdmins || role === "CASHIER";

  const [staffFilter, setStaffFilter] =
    useState("ALL");
  const [actionFilter, setActionFilter] =
    useState("ALL");
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] =
    useState("7D");
  const [activityOpen, setActivityOpen] =
    useState(false);
  const [activityLoading, setActivityLoading] =
    useState(false);
  const [activityLimit, setActivityLimit] =
    useState(50);
  const [resetUserId, setResetUserId] =
    useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<{ id: string; message: string; error: boolean } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(endpoint, {
        cache: "no-store", signal,
      });

      const body = (await response.json()) as
        | ResponseData
        | { message?: string };

      if (!response.ok) {
        throw new Error(
          "message" in body && body.message
            ? body.message
            : "Failed to load staff.",
        );
      }

      if (signal?.aborted) return;
      setError("");
      const next = body as ResponseData;

      setData((current) => ({
        ...next,
        activity:
          next.activityLoaded === false
            ? current?.activity ?? []
            : next.activity,
      }));
    } catch (error) {
      if (signal?.aborted) return;
      setError(
        error instanceof Error
          ? error.message
          : "Failed to load staff.",
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); });
    return () => controller.abort();
  }, [load]);

  const loadActivity = useCallback(async (signal: AbortSignal) => {
    try {
      setActivityLoading(true);
      setActivityError("");

      const url = new URL(endpoint, window.location.origin);
      url.searchParams.set("activity", "1");
      url.searchParams.set("limit", String(activityLimit));
      url.searchParams.set("dateRange", dateFilter);

      if (owner && branch !== "ALL") url.searchParams.set("branch", branch);
      if (staffFilter !== "ALL") {
        url.searchParams.set("staffId", staffFilter);
      }

      if (actionFilter !== "ALL") {
        url.searchParams.set("action", actionFilter);
      }

      const cleanSearch = search.trim();

      if (cleanSearch) {
        url.searchParams.set("search", cleanSearch);
      }

      const response = await fetch(url.toString(), {
        cache: "no-store", signal,
      });

      const body = (await response.json()) as
        | ResponseData
        | { message?: string };

      if (!response.ok) {
        throw new Error(
          "message" in body && body.message
            ? body.message
            : "Failed to load staff activity.",
        );
      }

      if (signal.aborted) return;
      const next = body as ResponseData;

      setData((current) => ({
        ...next,
        staff: next.staff ?? current?.staff ?? [],
        activity: next.activity ?? [],
      }));
    } catch (error) {
      if (signal.aborted) return;
      setActivityError(
        error instanceof Error
          ? error.message
          : "Failed to load staff activity.",
      );
    } finally {
      if (!signal.aborted) setActivityLoading(false);
    }
  }, [
    endpoint, owner, branch,
    activityLimit,
    dateFilter,
    staffFilter,
    actionFilter,
    search,
  ]);

  useEffect(() => {
    if (!activityOpen) {
      return;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      void loadActivity(controller.signal);
    }, search.trim() ? 300 : 0);

    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [activityOpen, loadActivity, search, revision]);


  async function createAccount() {
    if (saving) return;
    const email = emailField.current?.value ?? "";
    const password = passwordField.current?.value ?? "";
    const confirmation = confirmationField.current?.value ?? "";
    setSuccess("");
    if (password !== confirmation || !isStrongPassword(password)) {
      setError(password !== confirmation ? "The passwords do not match." : passwordRequirements);
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          email,
          password,
          ...(canCreateAdmins ? { role } : {}),
          ...(locationId ? { locationId } : {}),
        }),
      });

      const body = (await response.json()) as {
        message?: string;
      };

      if (!response.ok) {
        throw new Error(
          body.message || "Failed to create account.",
        );
      }

      setName("");
      if (emailField.current) emailField.current.value = "";
      if (passwordField.current) passwordField.current.value = "";
      if (confirmationField.current) confirmationField.current.value = "";
      setPasswordVersion(v => v + 1);
      setRole("CASHIER");
      setLocationId("");
      setSuccess("Account created successfully.");
      await load();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Failed to create account.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword(staff: Staff) {
    if (!canCreateAdmins || busyId) return;
    const fields = document.getElementById(`reset-${staff.id}`);
    const newPassword = fields?.querySelector<HTMLInputElement>('[name="staffNewPassword"]')?.value ?? "";
    const confirmPassword = fields?.querySelector<HTMLInputElement>('[name="staffConfirmPassword"]')?.value ?? "";
    setResetNotice(null);
    if (!isStrongPassword(newPassword) || newPassword !== confirmPassword) {
      setResetNotice({ id: staff.id, message: newPassword !== confirmPassword ? "The passwords do not match." : passwordRequirements, error: true });
      return;
    }

    try {
      setBusyId(staff.id);
      setError("");
      setSuccess("");

      const response = await fetch(
        `${endpoint}/${staff.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            newPassword,
            confirmPassword,
          }),
        },
      );

      const body = (await response.json()) as {
        message?: string;
      };

      if (!response.ok) {
        throw new Error(
          body.message || "Failed to reset password.",
        );
      }

      setResetNotice({ id: staff.id, message: body.message || "Password changed and sessions revoked.", error: false });
      setResetUserId(null);
      setSuccess(
        body.message ||
          "Password changed and sessions revoked.",
      );
    } catch (error) {
      setResetNotice({ id: staff.id, message: error instanceof Error ? error.message : "Failed to reset password.", error: true });
    } finally {
      setBusyId(null);
    }
  }

  async function deleteCashier(staff: Staff) {
    if(busyId)return;
    askDelete(null);
    setBusyId(staff.id);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(`${endpoint}/${encodeURIComponent(staff.id)}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok || !body.deleted) throw new Error(body.message || "Could not delete cashier.");
      if (staffFilter === staff.id) setStaffFilter("ALL");
      setSuccess(arabic ? "تم حذف حساب الكاشير." : "Cashier account deleted.");
      await load();
      setRevision(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete cashier.");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleAccount(
    staff: Staff,
  ) {
    try {
      setBusyId(staff.id);
      setError("");
      setSuccess("");

      const response = await fetch(
        `${endpoint}/${staff.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            isEnabled: !staff.isEnabled,
          }),
        },
      );

      const body = (await response.json()) as {
        message?: string;
      };

      if (!response.ok) {
        throw new Error(
          body.message || "Failed to update account.",
        );
      }

      setSuccess(
        staff.isEnabled
          ? "Account disabled."
          : "Account enabled.",
      );
      await load();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Failed to update account.",
      );
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-40 items-center justify-center">
        <LoaderCircle
          size={25}
          className="animate-spin"
          style={{
            color: themed ? theme?.accent : undefined,
          }}
        />
      </div>
    );
  }

  const sectionStyle = themed
    ? {
        borderColor: theme!.border,
        backgroundColor: theme!.surface,
        color: theme!.textPrimary,
        boxShadow: theme!.cardShadow,
      }
    : undefined;

  const raisedStyle = themed
    ? {
        borderColor: theme!.border,
        backgroundColor: theme!.surfaceRaised,
        color: theme!.textPrimary,
      }
    : undefined;

  const inputStyle = themed
    ? {
        borderColor: theme!.inputBorder,
        backgroundColor: theme!.inputBackground,
        color: theme!.textPrimary,
      }
    : undefined;

  const mutedStyle = themed
    ? { color: theme!.textMuted }
    : undefined;

  return (
    <section
      className={`space-y-5 border p-5 sm:p-6 ${
        themed
          ? ""
          : "rounded-[26px] border-black/[0.08] bg-white shadow-[0_12px_40px_rgba(15,23,42,0.05)]"
      }`}
      style={{
        ...sectionStyle,
        borderRadius: themed
          ? theme!.radiusLarge
          : undefined,
      }}
    >
      {deleting && <dialog aria-label={arabic?"حذف الحساب":"Delete account"} className="m-auto w-[min(92vw,410px)] rounded-3xl bg-white p-6 text-zinc-900 shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm" ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={()=>askDelete(null)}>
        <p className="wrap-anywhere">{arabic
      ? `حذف حساب ${deleting.name} نهائيًا؟ سيتم تسجيل خروجه مع الاحتفاظ بسجل العمليات.`
      : `Permanently delete ${deleting.name} (${deleting.email})? This signs them out and keeps past transactions. This cannot be undone.`}</p>
        <div className="mt-5 flex justify-end gap-3">
          <button type="button" className="rounded-xl border px-4 py-3" onClick={()=>askDelete(null)}>{arabic?"إلغاء":"Cancel"}</button>
          <button type="button" className="rounded-xl bg-red-700 px-4 py-3 text-white" disabled={!!busyId} onClick={()=>void deleteCashier(deleting)}>{arabic?"حذف":"Delete account"}</button>
        </div>
      </dialog>}
      <div>
        <div className="flex items-center gap-2">
          <ShieldCheck size={18} />
          <h2 className="text-lg font-semibold">
            {title}
          </h2>
        </div>

        <p
          className={`mt-1 text-sm ${
            themed ? "" : "text-[#77777E]"
          }`}
          style={mutedStyle}
        >
          Manage staff access without deleting their historical activity.
        </p>
      </div>

      {(error || success) && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            error
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {error || success}
        </div>
      )}

      <div
        className={`border p-4 ${
          themed
            ? ""
            : "rounded-2xl border-black/[0.07] bg-[#F8F8F9]"
        }`}
        style={{
          ...raisedStyle,
          borderRadius: themed
            ? theme!.radiusMedium
            : undefined,
        }}
      >
        <div className="flex items-center gap-2">
          <Plus size={16} />
          <p className="text-sm font-semibold">
            Add account
          </p>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <input
            value={name}
            onChange={(event) =>
              setName(event.target.value)
            }
            placeholder="Name"
            className={`h-11 border px-3 text-base outline-none sm:text-sm ${
              themed
                ? ""
                : "rounded-xl border-black/[0.10] bg-white"
            }`}
            style={{
              ...inputStyle,
              borderRadius: themed
                ? theme!.radiusMedium
                : undefined,
            }}
          />

          <input
            type="email"
            ref={emailField}
            placeholder="Email"
            className={`h-11 border px-3 text-base outline-none sm:text-sm ${
              themed
                ? ""
                : "rounded-xl border-black/[0.10] bg-white"
            }`}
            style={{
              ...inputStyle,
              borderRadius: themed
                ? theme!.radiusMedium
                : undefined,
            }}
          />

          <StaffPasswordInput key={`password-${passwordVersion}`} ref={passwordField}
            placeholder={arabic ? "كلمة المرور المؤقتة" : "Temporary password"}
            className="h-11 rounded-xl border border-black/10 text-base sm:text-sm" style={inputStyle} />
          <StaffPasswordInput key={`confirmation-${passwordVersion}`} ref={confirmationField}
            placeholder={arabic ? "تأكيد كلمة المرور المؤقتة" : "Confirm temporary password"}
            className="h-11 rounded-xl border border-black/10 text-base sm:text-sm" style={inputStyle} />
          {canCreateAdmins ? (
            <select
              value={role}
              onChange={(event) =>
                setRole(event.target.value as Role)
              }
              className={`h-11 border px-3 text-base outline-none sm:text-sm ${
              themed
                ? ""
                : "rounded-xl border-black/[0.10] bg-white"
            }`}
            style={{
              ...inputStyle,
              borderRadius: themed
                ? theme!.radiusMedium
                : undefined,
            }}
            >
              <option value="CASHIER">
                Cashier
              </option>
              <option value="CAFE_ADMIN">
                Admin
              </option>
            </select>
          ) : null}
          {selectingCashier && locations.length > 0 ? (
            <select
              aria-label={t("Cashier branch")}
              className="h-11 min-w-0 rounded-xl border px-3 text-base sm:text-sm"
              style={inputStyle}
              value={locationId}
              disabled={saving}
              onChange={event => setLocationId(event.target.value)}
            >
              <option value="">{t("Choose a branch")}</option>
              {locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          ) : selectingCashier ? (
            <div
              className={`flex h-11 items-center border px-3 text-sm ${
                themed
                  ? ""
                  : "rounded-xl border-black/[0.08] bg-white text-[#66666D]"
              }`}
              style={{
                ...inputStyle,
                color: themed
                  ? theme!.textSecondary
                  : undefined,
                borderRadius: themed
                  ? theme!.radiusMedium
                  : undefined,
              }}
            >
              Cashier access
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={createAccount}
          disabled={saving || loading || (selectingCashier && locations.length > 0 && !locationId)}
          className={`mt-3 flex h-11 w-full touch-manipulation items-center justify-center gap-2 px-4 text-sm font-semibold transition active:opacity-80 disabled:opacity-50 sm:w-auto ${
            themed
              ? ""
              : "rounded-xl bg-[#1D1D1F] text-white"
          }`}
          style={
            themed
              ? {
                  backgroundColor: theme!.accent,
                  color: theme!.buttonText,
                  borderRadius: theme!.radiusMedium,
                }
              : undefined
          }
        >
          {saving ? (
            <LoaderCircle
              size={16}
              className="animate-spin"
            />
          ) : (
            <Plus size={16} />
          )}
          Create {canCreateAdmins ? "account" : "cashier"}
        </button>

        <p
          className={`mt-2 text-xs ${
            themed ? "" : "text-[#8E8E94]"
          }`}
          style={mutedStyle}
        >
          {passwordRequirements}
        </p>
      </div>

      <div>
        <div className="mb-3 flex items-center gap-2">
          <Users size={17} />
          <p className="text-sm font-semibold">
            Accounts
          </p>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          {(data?.staff ?? []).map((staff) => (
            <div
              key={staff.id}
              className={`border p-4 ${
                themed
                  ? ""
                  : "rounded-2xl border-black/[0.07] bg-[#FAFAFB]"
              }`}
              style={{
                ...raisedStyle,
                borderRadius: themed
                  ? theme!.radiusMedium
                  : undefined,
              }}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {staff.role === "CAFE_ADMIN" ? (
                      <ShieldCheck size={15} />
                    ) : (
                      <UserRound size={15} />
                    )}
                    <p className="truncate font-medium">
                      {staff.name}
                    </p>
                  </div>

                  <p className={`mt-1 truncate text-xs ${
                    themed ? "" : "text-[#77777E]"
                  }`}
                  style={mutedStyle}>
                    {staff.email}
                  </p>

                  <p
                    className={`mt-2 text-xs ${
                      themed ? "" : "text-[#9999A0]"
                    }`}
                    style={mutedStyle}
                  >
                    {staff.role === "CAFE_ADMIN"
                      ? "Admin"
                      : "Cashier"}{" "}
                    {staff.location && <>· {staff.location.name} </>}
                    · {staff.activityCount} actions{points ? " across all branches" : ""} ·{" "}
                    {formatDateTime(
                      staff.lastActivityAt,
                    )}
                  </p>
                </div>

                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    themed
                      ? ""
                      : staff.isEnabled
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-red-50 text-red-700"
                  }`}
                  style={
                    themed
                      ? {
                          backgroundColor: staff.isEnabled
                            ? `${theme!.success}18`
                            : `${theme!.danger}18`,
                          color: staff.isEnabled
                            ? theme!.success
                            : theme!.danger,
                        }
                      : undefined
                  }
                >
                  {staff.isEnabled
                    ? "Enabled"
                    : "Disabled"}
                </span>
              </div>

              {!staff.isCurrentUser &&
                (canCreateAdmins ||
                  staff.role === "CASHIER") && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        toggleAccount(staff)
                      }
                      disabled={!!busyId}
                      className={`min-h-11 border px-3 text-xs font-semibold disabled:opacity-50 ${
                        themed
                          ? ""
                          : "rounded-lg border-black/[0.10] bg-white text-[#44444A]"
                      }`}
                      style={
                        themed
                          ? {
                              borderColor: theme!.border,
                              backgroundColor:
                                theme!.inputBackground,
                              color: staff.isEnabled
                                ? theme!.danger
                                : theme!.success,
                              borderRadius:
                                theme!.radiusMedium,
                            }
                          : undefined
                      }
                    >
                      {busyId === staff.id
                        ? "Updating..."
                        : staff.isEnabled
                          ? "Disable account"
                          : "Enable account"}
                    </button>

                    {owner && staff.role === "CASHIER" && <button type="button" disabled={!!busyId}
                      className="min-h-11 rounded-xl border px-3 text-sm font-semibold disabled:opacity-50"
                      style={{ color: theme?.danger, borderColor: theme?.danger }}
                      onClick={() => askDelete(staff)}>
                      {arabic ? "حذف الكاشير" : "Delete cashier"}
                    </button>}
                    {canCreateAdmins && (
                      <button
                        type="button"
                        onClick={() => {
                          setResetUserId(
                            resetUserId === staff.id
                              ? null
                              : staff.id,
                          );
                          setError("");
                          setSuccess("");
                        }}
                        className="h-9 rounded-lg border border-black/[0.10] bg-white px-3 text-xs font-semibold text-[#44444A]"
                      >
                        Reset password
                      </button>
                    )}
                  </div>
                )}

              {resetNotice?.id === staff.id && <p role={resetNotice.error ? "alert" : "status"} className={`mt-3 text-sm ${resetNotice.error ? "text-red-700" : "text-emerald-700"}`}>{resetNotice.message}</p>}
              {canCreateAdmins &&
                resetUserId === staff.id && (
                  <div id={`reset-${staff.id}`} className="mt-3 rounded-xl border border-black/[0.08] bg-white p-3" onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void resetPassword(staff); } }}>
                    <p className="text-xs font-semibold text-[#44444A]">
                      Set a new password for {staff.name}
                    </p>

                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <StaffPasswordInput
                        name="staffNewPassword" autoComplete="new-password" placeholder="New password"
                        className="h-10 rounded-lg border border-black/[0.10] bg-white text-base text-zinc-900 sm:text-xs"
                      />
                      <StaffPasswordInput
                        name="staffConfirmPassword" autoComplete="new-password" placeholder="Confirm password"
                        className="h-10 rounded-lg border border-black/[0.10] bg-white text-base text-zinc-900 sm:text-xs"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        resetPassword(staff)
                      }
                      disabled={busyId === staff.id}
                      className="mt-2 h-9 rounded-lg bg-[#1D1D1F] px-3 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {busyId === staff.id
                        ? "Changing..."
                        : "Change password"}
                    </button>
                  </div>
                )}
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Activity size={17} />
            <div>
              <p className="text-sm font-semibold">Staff activity</p>
              <p className="mt-0.5 text-xs" style={mutedStyle}>
                {owner ? "Filter transactions by branch, staff member, date or action." : "Audit history only loads when you open it."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => { setActivityLoading(true); setActivityOpen((current) => !current); }}
            className={`h-10 border px-4 text-xs font-semibold transition ${themed ? "" : "rounded-xl border-black/[0.08] bg-white text-[#44444A]"}`}
            style={
              themed
                ? {
                    borderColor: theme!.border,
                    backgroundColor: theme!.inputBackground,
                    color: theme!.textSecondary,
                    borderRadius: theme!.radiusMedium,
                  }
                : undefined
            }
          >
            {activityOpen ? "Hide activity" : "View activity"}
          </button>
        </div>

        {activityOpen && (
          <div className="mt-4">
            <div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-3 [&_select]:min-h-11 [&_select]:w-full [&_select]:min-w-0"
              onChangeCapture={() => setActivityLoading(true)}>
              {owner && <select aria-label="Activity branch" value={branch} onChange={event => setBranch(event.target.value)}
                className="rounded-xl border px-3 text-base font-semibold sm:text-sm" style={inputStyle}>
                <option value="ALL">All branches</option>
                {(data?.activityLocations ?? locations).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>}
              <div
                className={`flex h-10 items-center border px-3 ${themed ? "" : "rounded-xl border-black/[0.08] bg-[#FAFAFB]"}`}
                style={{
                  ...inputStyle,
                  borderRadius: themed ? theme!.radiusMedium : undefined,
                }}
              >
                <Search
                  size={14}
                  className={themed ? "mr-2" : "mr-2 text-[#9999A0]"}
                  style={themed ? { color: theme!.textMuted } : undefined}
                />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label="Search activity" placeholder={points ? "Staff, member or reward" : "Search staff or customer"}
                  className="w-full bg-transparent text-base outline-none sm:text-xs"
                  style={{ color: themed ? theme!.textPrimary : undefined }}
                />
              </div>

              <select
                aria-label="Staff member" value={staffFilter}
                onChange={(event) => setStaffFilter(event.target.value)}
                className={`h-10 border px-3 text-base sm:text-xs ${themed ? "" : "rounded-xl border-black/[0.08] bg-[#FAFAFB]"}`}
                style={{ ...inputStyle, borderRadius: themed ? theme!.radiusMedium : undefined }}
              >
                <option value="ALL">All staff</option>
                {(data?.staff ?? []).map((staff) => (
                  <option key={staff.id} value={staff.id}>{staff.name}</option>
                ))}
              </select>

              <select
                aria-label="Date range" value={dateFilter}
                onChange={(event) => setDateFilter(event.target.value)}
                className={`h-10 border px-3 text-base sm:text-xs ${themed ? "" : "rounded-xl border-black/[0.08] bg-[#FAFAFB]"}`}
                style={{ ...inputStyle, borderRadius: themed ? theme!.radiusMedium : undefined }}
              >
                <option value="TODAY">{owner ? "Last 24 hours" : "Today"}</option>
                <option value="7D">Last 7 days</option>
                <option value="30D">Last 30 days</option>
                <option value="ALL">All time</option>
              </select>

              <select
                aria-label="Action" value={actionFilter}
                onChange={(event) => setActionFilter(event.target.value)}
                className={`h-10 border px-3 text-base sm:text-xs ${themed ? "" : "rounded-xl border-black/[0.08] bg-[#FAFAFB]"}`}
                style={{ ...inputStyle, borderRadius: themed ? theme!.radiusMedium : undefined }}
              >
                <option value="ALL">All actions</option>
                {points ? <>
                  <option value="PURCHASE">Purchases</option>
                  <option value="REDEMPTION">Reward redemptions</option>
                  <option value="REFUND">Refunds</option>
                  {cafeTheme?.cafe.slug === "rony-el-soury" && <option value="REFERRAL">{arabic ? "مكافآت الدعوات" : "Referral bonuses"}</option>}
                </> : <>
                  <option value="ADD">Stamps / visits</option>
                  <option value="REDEEM">Reward redemptions</option>
                </>}
                <option value="BIRTHDAY_REDEEM">Birthday redemptions</option>
              </select>

              <select
                aria-label="Result limit" value={activityLimit}
                onChange={(event) => setActivityLimit(Number(event.target.value))}
                className={`h-10 border px-3 text-base sm:text-xs ${themed ? "" : "rounded-xl border-black/[0.08] bg-[#FAFAFB]"}`}
                style={{ ...inputStyle, borderRadius: themed ? theme!.radiusMedium : undefined }}
              >
                {[25, 50, 100, 250, 500, 1000].map((limit) => (
                  <option key={limit} value={limit}>Show {limit}</option>
                ))}
              </select>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span aria-live="polite">{activityLoading ? "Loading…" : activityError ? "" : `Showing ${data?.activity.length ?? 0} ${data?.activity.length === 1 ? "action" : "actions"}`}</span>
              <button type="button" disabled={activityLoading} className="min-h-11 px-2 font-semibold underline underline-offset-4"
                onClick={() => { setActivityLoading(true); setRevision(n => n + 1); }}>Refresh activity</button>
            </div>
            <div
              className={`mt-3 max-h-[520px] overflow-y-auto border ${themed ? "" : "rounded-2xl border-black/[0.07]"}`}
              style={{
                borderColor: themed ? theme!.border : undefined,
                borderRadius: themed ? theme!.radiusMedium : undefined,
              }}
            >
              {activityLoading ? (
                <div className="flex min-h-32 items-center justify-center">
                  <LoaderCircle
                    size={22}
                    className="animate-spin"
                    style={{ color: themed ? theme!.accent : undefined }}
                  />
                </div>
              ) : activityError ? <p role="alert" className="p-4">{activityError}</p> : (data?.activity ?? []).length === 0 ? (
                <div
                  className={`p-8 text-center text-sm ${themed ? "" : "text-[#88888F]"}`}
                  style={mutedStyle}
                >
                  No matching staff activity.
                </div>
              ) : (
                (data?.activity ?? []).map((row) => (
                  <div
                    key={row.id}
                    className={`flex flex-col gap-2 border-b px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between ${themed ? "" : "border-black/[0.06]"}`}
                    style={{ borderColor: themed ? theme!.border : undefined }}
                  >
                    <div className="min-w-0 wrap-anywhere">
                      <p className="text-sm font-medium">
                        {row.user?.name || "Former staff member"}{" · "}
                        {row.type === "REFERRAL" ? (arabic ? "مكافأة دعوة صديقة" : "Referral bonus") : row.type === "PURCHASE" ? "Purchase" : row.type === "REFUND" ? "Refund"
                          : row.type === "REDEMPTION" ? `Redeemed ${row.description || "reward"}` : row.type === "ADD"
                          ? "Added stamp / visit"
                          : row.type === "BIRTHDAY_REDEEM"
                            ? "Redeemed birthday reward"
                            : "Redeemed reward"}
                      </p>

                      <p
                        className={`mt-1 text-xs ${themed ? "" : "text-[#77777E]"}`}
                        style={mutedStyle}
                      >
                        {row.customer ? `${row.customer.name} · ${row.customer.memberNumber}` : arabic ? "عميل محذوف" : "Deleted customer"}
                        {row.location && <> · {row.location.name}</>}
                        {row.type === "ADD" && (row.purchaseAmount != null || (cafeTheme?.cafe.slug === "mb-vape" || /loretto/i.test((cafeTheme?.cafe.slug ?? "") + (cafeTheme?.cafe.name ?? "")))) && <span className="ml-2 font-semibold">{row.purchaseAmount == null ? "Amount not recorded" : `${Number(row.purchaseAmount).toLocaleString("en-EG")} ${currency(cafeTheme?.cafe.slug)}`}</span>}
                      </p>
                      {row.delta != null && <div className="mt-2 space-y-1 text-sm tabular-nums">
                        <p className="font-semibold">{row.purchaseAmount != null && <>{Number(row.purchaseAmount).toLocaleString("en-EG")} {currency(cafeTheme?.cafe.slug)} · </>}
                          <bdi>{Number(row.delta) > 0 ? "+" : ""}{row.delta} {unit}</bdi></p>
                        <p className="text-xs" style={mutedStyle}>Balance after: {row.balanceAfter} {unit}</p>
                        {row.type === "REFUND" && row.description && <p className="text-xs">{row.description}</p>}
                      </div>}
                    </div>

                    <div
                      className={`flex items-center gap-2 text-xs ${themed ? "" : "text-[#8E8E94]"}`}
                      style={mutedStyle}
                    >
                      <CheckCircle2 size={13} />
                      {formatDateTime(row.createdAt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
