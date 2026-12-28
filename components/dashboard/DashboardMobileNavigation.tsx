"use client";

import { useState } from "react";
import { Ellipsis } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useBeLoyalLanguage } from "@/components/language/LanguageToggle";
import { useCafeTheme } from "@/components/theme/CafeThemeProvider";
import { SlidingSelection } from "@/components/ui/sliding-selection";

import type { DashboardNavigationItem } from "./DashboardFrame";
import { isDashboardCurrentPage } from "./cafe-navigation";

export default function DashboardMobileNavigation({ items }: { items: readonly DashboardNavigationItem[] }) {
  const pathname = usePathname();
  const { t, arabic, dir } = useBeLoyalLanguage();
  const { theme, cafe } = useCafeTheme();
  const [open, setOpen] = useState(false);
  const available = items.filter(item => !item.desktopOnly);
  const compact = cafe.businessType !== "WOMENS_SALON" && available.length > 5 && (cafe.businessType === "PHARMACY" || cafe.loyaltyMode === "POINTS");
  const extra = compact ? available.filter(item => ["/dashboard/customers", "/dashboard/settings", "/dashboard/missing-medications"].includes(item.href)) : [];
  const mobileItems = available.filter(item => !extra.includes(item));
  const inMore = extra.some(item => isDashboardCurrentPage(pathname, item.href));
  const more = arabic ? "المزيد" : "More";

  return (
    <nav
      data-dashboard-mobile-nav=""
      aria-label={t("Business dashboard navigation")}
      className="z-20 shrink-0 border-t bg-[var(--dashboard-chrome)] px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:hidden"
      style={{ borderColor: theme.border }}
    >
      <SlidingSelection
        value={pathname}
        indicatorColor={theme.accentSoft}
        className="grid gap-0.5"
        style={{ gridTemplateColumns: `repeat(${mobileItems.length + Number(compact)}, minmax(0, 1fr))` }}
      >
        {mobileItems.map(({ href, label, mobileLabel, icon: Icon }) => {
          const active = isDashboardCurrentPage(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              prefetch={href !== "/dashboard/missing-medications"}
              aria-label={t(label)}
              aria-current={active ? "page" : undefined}
              data-selection={active ? "active" : undefined}
              className="flex min-h-12 min-w-0 touch-manipulation flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1 text-[11px] leading-tight font-semibold active:opacity-75 motion-safe:transition-colors"
              style={{ color: active ? theme.accent : theme.textSecondary }}
            >
              <Icon size={19} aria-hidden="true" />
              <span className="max-w-full wrap-anywhere text-center">{compact && href === "/dashboard" ? t("Overview") :
                compact && href === "/dashboard/campaigns" ? (arabic ? "الرسائل" : "Messages") : t(mobileLabel)}</span>
            </Link>
          );
        })}
        {compact && <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
          data-selection={inMore ? "active" : undefined} style={{color: inMore ? theme.accent : theme.textSecondary}}
          className="flex min-h-12 flex-col items-center justify-center gap-1 text-[11px] font-semibold">
          <Ellipsis size={19}/>{more}
        </button>}
      </SlidingSelection>
      {compact && <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir={dir} className="max-w-sm">
          <DialogTitle>{more}</DialogTitle>
          {extra.map(({href,label,icon:Icon}) => <Link key={href} href={href} prefetch={false}
            className="flex min-h-12 items-center gap-3 rounded-xl border px-4 font-medium"
            onClick={() => setOpen(false)}><Icon size={18}/>{t(label)}</Link>)}
        </DialogContent>
      </Dialog>}
    </nav>
  );
}
