import {
  ClipboardList,
  Database,
  LayoutDashboard,
  Bell,
  Monitor,
  Settings,
  Smartphone,
  Users,
} from "lucide-react";

export const cafeNavigation = [
  {
    label: "Overview",
    mobileLabel: "Home",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Members",
    mobileLabel: "Members",
    href: "/dashboard/members",
    icon: Users,
  },
  {
    label: "Customers",
    adminOnly: true,
    mobileLabel: "Data",
    href: "/dashboard/customers",
    icon: Database,
  },
  {
    label: "USB Scanner",
    mobileLabel: "USB",
    desktopOnly: true,
    href: "/dashboard/scanner",
    icon: Monitor,
  },
  {
    label: "Phone Scanner",
    mobileLabel: "Scan",
    href: "/dashboard/scanner/phone",
    icon: Smartphone,
  },
  {
    label: "Campaigns",
    adminOnly: true,
    mobileLabel: "Offers",
    href: "/dashboard/campaigns",
    icon: Bell,
  },
  {
    label: "Settings",
    adminOnly: true,
    mobileLabel: "Setup",
    href: "/dashboard/settings",
    icon: Settings,
  },
] as const;

export function isDashboardCurrentPage(
  pathname: string,
  href: string,
) {
  if (href === "/dashboard") {
    return pathname === href;
  }

  if (href === "/dashboard/scanner") {
    return pathname === href;
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

type NavigationOptions = {
  businessType: string;
  loyaltyMode?: string;
  slug: string;
  userRole: "CAFE_ADMIN" | "CASHIER";
  pharmacyEnabled: boolean;
};

export function dashboardNavigation({ businessType, loyaltyMode, slug, userRole, pharmacyEnabled }: NavigationOptions) {
  const clients = businessType === "BARBERSHOP" || businessType === "WOMENS_SALON";
  const cashier = userRole === "CASHIER";
  const hybrid = loyaltyMode === "HYBRID";
  const items = cafeNavigation
    .filter(item => !cashier || !("adminOnly" in item))
    .filter(item => !hybrid || slug === "oja" ||
      (item.href !== "/dashboard/customers" && (!cashier || item.href !== "/dashboard/members")))
    .map(item => {
      if (clients && item.href === "/dashboard/members") return { ...item, label: "Clients", mobileLabel: "Clients" };
      if (hybrid && item.href === "/dashboard/customers") return { ...item, label: "Customer Data" };
      return item;
    });
  return pharmacyEnabled && businessType === "PHARMACY"
    ? [...items, { label: "Missing Medications", mobileLabel: "Missing", href: "/dashboard/missing-medications", icon: ClipboardList }]
    : items;
}
