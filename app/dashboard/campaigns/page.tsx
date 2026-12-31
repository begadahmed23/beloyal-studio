"use client";
import { useSearchParams } from "next/navigation";
import { useCafeTheme } from "@/components/theme/CafeThemeProvider";
import WalletCampaigns from "@/components/wallet/WalletCampaigns";
export default function CampaignsPage() {
 const { cafe, theme, userRole } = useCafeTheme();
 const params = useSearchParams();
 const cashier = userRole === "CASHIER";
 const staffCampaigns = (cafe.slug === "rony-el-soury" || cafe.slug === "point");
 if(cashier && !staffCampaigns) return null;
 const birthday = staffCampaigns ? params.get("birthday") ?? "" : "";
 const louran = cafe.slug === "mr-louran" && cafe.loyaltyMode === "STAMPS";
 const points = cafe.loyaltyMode === "POINTS";
 const salon = cafe.businessType === "WOMENS_SALON";
 const palette = points && cafe.slug === "firey-nash" ? {
   "--wallet-surface":"#19191b", "--wallet-raised":"#101012", "--wallet-border":"#48484f",
   "--wallet-text":"#fafafa", "--wallet-secondary":"#e4e4e7", "--wallet-muted":"#c4c4cd",
   "--wallet-accent":"#ff9b4b", "--wallet-accent-text":"#120b05", color:"#fafafa",
   fontFamily:"system-ui, sans-serif", colorScheme:"dark", backgroundColor:"#101012", borderColor:"#48484f",
 } : {};
 return <div data-louran-panel={louran || undefined} className="min-w-0 border p-3 shadow-sm sm:p-5 lg:p-6" style={{backgroundColor:theme.surfaceRaised,borderColor:theme.border,borderRadius:theme.radiusLarge,"--wallet-surface":theme.surface,"--wallet-raised":theme.surfaceRaised,"--wallet-border":theme.border,"--wallet-text":theme.textPrimary,"--wallet-secondary":theme.textSecondary,"--wallet-muted":theme.textMuted,"--wallet-accent":theme.accent,"--wallet-accent-text":theme.accentText,color:theme.textPrimary,...palette} as React.CSSProperties}><WalletCampaigns carService={cafe.slug === "point"} key={birthday} birthday={birthday} cashier={cashier} salon={salon} louran={louran} hybridMode={cafe.loyaltyMode==="HYBRID"} branded businessCanSend pharmacyMode={cafe.businessType === "PHARMACY"} pointsMode={cafe.loyaltyMode === "POINTS"} businesses={[{id:cafe.id,name:cafe.name,theme}]} initialCafeId={cafe.id} /></div>;
}
