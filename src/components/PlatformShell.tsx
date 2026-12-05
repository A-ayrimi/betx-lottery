"use client";

import type { ReactNode } from "react";
import { Compliance } from "./Compliance";
import { Header } from "./Header";
import { InstallBanner } from "./InstallPrompt";
import { MaintenanceBanner } from "./MaintenanceBanner";
import { MobileBottomNavigation, PlatformSidebar } from "./PlatformNavigation";
import { SiteFooter } from "./Sections";
import { ScrollToTop } from "./ScrollToTop";
import { Toasts } from "./Toasts";
import { useI18n } from "@/i18n/client";

export function PlatformShell({
  children,
  demoMode,
  maintenance,
  year,
}: {
  children: ReactNode;
  demoMode: boolean;
  maintenance: boolean;
  year: number;
}) {
  const { d } = useI18n();

  return (
    <div className="min-h-screen">
      <a href="#main-content" className="focus-ring sr-only fixed start-4 top-4 z-[150] rounded-lg bg-[#101a2d] px-4 py-3 text-white focus:not-sr-only">
        {d.ui.skipToContent}
      </a>
      <div className="flex min-h-screen">
        <PlatformSidebar />
        <div className="min-w-0 flex-1 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
          <div className="sticky top-0 z-50">
            {demoMode ? (
              <p className="border-b border-foil/30 bg-foil px-4 py-1.5 text-center font-display text-[11px] font-bold tracking-[0.14em] text-[#161206]">
                {d.wc.demoBadge}
              </p>
            ) : null}
            <MaintenanceBanner enabled={maintenance} message={d.ui.maintenanceBanner} />
            <Header />
          </div>
          <main id="main-content" tabIndex={-1} className="min-w-0 scroll-mt-24 pt-2 outline-none">
            {children}
          </main>
          <SiteFooter year={year} />
        </div>
      </div>
      <MobileBottomNavigation />
      <Toasts />
      <InstallBanner />
      <Compliance />
    </div>
  );
}
