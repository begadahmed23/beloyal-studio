"use client";

import { Gift, Store, Palette, MapPin, Cake, Users, MessageCircle, CreditCard } from "lucide-react";
import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import Hybrid from "@/components/hybrid/Hybrid";
import dynamic from "next/dynamic";
import StoreLocations from "@/components/settings/StoreLocations";
import BirthdayRewardsSettings from "@/components/settings/BirthdayRewardsSettings";
import CafeSettingsForm, { AccountSubscriptionSettings } from "@/components/settings/CafeSettingsForm";
import StaffManagementPanel from "@/components/staff/StaffManagementPanel";
import { useCafeTheme } from "@/components/theme/CafeThemeProvider";

const PointsDashboard = dynamic(() => import("@/components/dashboard/PointsDashboard"));
export default function SettingsPage() {

  const { arabic, dir } = useBeLoyalLanguage();
  const router = useRouter();
  const { cafe, userRole, theme } = useCafeTheme();

  const pharmacy = cafe.businessType === "PHARMACY";
  const [tab, setTab] = useState(pharmacy ? "business" : "rewards");

  useEffect(() => {
    if (userRole === "CASHIER") {
      router.replace("/dashboard");
    }
  }, [router, userRole]);

  if (userRole === "CASHIER") {
    return null;
  }

  const hybrid=cafe.loyaltyMode==="HYBRID";
  const louran = cafe.slug === "mr-louran" && cafe.loyaltyMode === "STAMPS";
  if (louran || hybrid || pharmacy || cafe.loyaltyMode === "POINTS") {
    const tabs = [
      ["rewards",hybrid?"Loyalty":"Rewards",hybrid?"الولاء":"المكافآت",Gift], ["business","Business","النشاط",Store],
      ["brand","Appearance","المظهر",Palette], ["branches","Branches","الفروع",MapPin],
      ["birthdays","Birthdays","أعياد الميلاد",Cake], ["team","Staff","الموظفون",Users],
      ["feedback","Feedback","التقييمات",MessageCircle], ["account","Account","الحساب",CreditCard],
    ] as const;
    return <div data-louran-panel={louran || undefined} dir={dir} className="min-w-0 space-y-5 text-foreground">
      <header><p className="text-sm text-muted-foreground">{cafe.name}</p>
        <h1 className="text-3xl font-semibold tracking-tight">{arabic ? "الإعدادات" : "Settings"}</h1>
      </header>
      <nav aria-label={arabic ? "أقسام الإعدادات" : "Settings sections"} className={`grid grid-cols-2 gap-2 ${pharmacy ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
        {tabs.filter(([id]) => hybrid ? !["brand","feedback","business","birthdays"].includes(id) : !pharmacy || (id !== "rewards" && id !== "birthdays")).map(([id,en,ar,Icon]) => <button key={id} type="button" aria-pressed={tab === id}
          onClick={() => setTab(id)}
          className={`flex min-h-12 min-w-0 items-center gap-2 rounded-xl border px-3 text-start text-sm font-semibold ${tab===id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary"}`}>
          <Icon size={16} className="shrink-0"/><span className="wrap-anywhere">{arabic ? ar : en}</span>
        </button>)}
      </nav>
      {hybrid&&<div hidden={tab!=="rewards"}><Hybrid initial="Settings"/></div>}
      {!pharmacy&&!hybrid&&!louran && <div hidden={tab !== "rewards"}><PointsDashboard view="rewards"/></div>}
      {!hybrid&&<div hidden={!(louran ? ["rewards","business","brand","feedback"] : ["business","brand","feedback"]).includes(tab)}><CafeSettingsForm panel={louran && tab==="rewards" ? "stamps" : tab}/></div>}
      <div hidden={tab !== "branches"}>{(!hybrid||tab==="branches")&&<StoreLocations key={cafe.id}/>}</div>
      <div hidden={tab !== "birthdays"}>{!hybrid&&cafe.businessType !== "PHARMACY" && <BirthdayRewardsSettings/>}</div>
      <div hidden={tab !== "team"}>{(!hybrid||tab==="team")&&<StaffManagementPanel endpoint="/api/cafe/staff" title={arabic ? "الموظفون ونشاط الكاشير" : "Staff & cashier activity"}/>}</div>
      <div hidden={tab !== "account"}>{(!hybrid||tab==="account")&&<AccountSubscriptionSettings/>}</div>
    </div>;
  }

  return (
    <div className="space-y-7 border p-3 shadow-sm sm:p-5 lg:p-6" style={{ backgroundColor: theme.surfaceRaised, borderColor: theme.border, borderRadius: theme.radiusLarge }}>
      <CafeSettingsForm />
      <StoreLocations key={cafe.id} />
      {!hybrid&&cafe.businessType !== "PHARMACY" && <BirthdayRewardsSettings />}
      <StaffManagementPanel
        endpoint="/api/cafe/staff"
        title="Staff & cashier activity"
      />
      <AccountSubscriptionSettings />
    </div>
  );
}
