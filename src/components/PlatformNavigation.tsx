"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { ReactNode } from "react";
import { useI18n } from "@/i18n/client";
import { usd } from "@/lib/format";
import { useApp } from "./AppProvider";
import { BalanceBadge } from "./BalanceBadge";
import { LanguageSwitcher } from "./LanguageSwitcher";

type NavItem = { path: string; label: string; icon: string };

function Icon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
    dashboard: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></>,
    pools: <><circle cx="12" cy="12" r="9" /><path d="M8 12h8M12 8v8" /></>,
    wheel: <><circle cx="12" cy="12" r="9" /><path d="m12 3 2 7 7 2-7 2-2 7-2-7-7-2 7-2 2-7Z" /></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18M16 14h2" /><path d="M6 5V3h12v2" /></>,
    referrals: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 14c2.8 0 5 2.2 5 5" /></>,
    history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2M4 5v4h4" /></>,
    verify: <><path d="M12 3 20 6v5c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6l8-3Z" /><path d="m8.5 12 2.3 2.3 4.7-4.7" /></>,
    treasury: <><path d="M3 9h18M5 9v10m5-10v10m4-10v10m5-10v10M3 21h18M12 3 3 7h18l-9-4Z" /></>,
    jackpot: <><path d="M5 4h14l2 5-9 12L3 9l2-5Z" /><path d="M3 9h18M9 4l3 17 3-17M5 4l4 5m10-5-4 5" /></>,
    responsible: <><path d="M12 21s-8-4.4-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.6-8 11-8 11Z" /><path d="M8 12h2l1-2 2 4 1-2h2" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9a2.5 2.5 0 1 1 4.4 1.6c-1.1 1.1-2 1.4-2 3M12 17h.01" /></>,
    leaderboard: <><path d="M4 20h16M6 17V9h3v8m3 0V4h3v13m3 0v-5h3v5" /></>,
    account: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.7-4 3.5-6 8-6s7.3 2 8 6" /></>,
  };
  return <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{paths[name] ?? paths.home}</svg>;
}

function normalizedPath(pathname: string) {
  const withoutLocale = pathname.replace(/^\/[a-z]{2}(?=\/|$)/, "") || "/";
  return withoutLocale.length > 1 ? withoutLocale.replace(/\/+$/, "") : withoutLocale;
}

function activeFor(pathname: string, path: string) {
  const current = normalizedPath(pathname);
  return path === "/" ? current === "/" : current === path || current.startsWith(`${path}/`);
}

export function PlatformSidebar() {
  const pathname = usePathname();
  const { d, href, locale } = useI18n();
  const { state, demoEnabled, isPreview, isDemoSession, openWalletConnect } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const user = state?.user;
  const primary: NavItem[] = [
    { path: "/", label: d.platformNav.home, icon: "home" },
    { path: "/dashboard", label: d.platformNav.dashboard, icon: "dashboard" },
    { path: "/pools", label: d.platformNav.pools, icon: "pools" },
    { path: "/wheel", label: d.platformNav.wheel, icon: "wheel" },
    { path: "/wallet", label: d.platformNav.wallet, icon: "wallet" },
  ];
  const secondary: NavItem[] = [
    { path: "/referrals", label: d.platformNav.referrals, icon: "referrals" },
    { path: "/history", label: d.platformNav.history, icon: "history" },
    { path: "/verify", label: d.platformNav.verify, icon: "verify" },
    { path: "/treasury", label: d.platformNav.treasury, icon: "treasury" },
    { path: "/jackpot", label: d.platformNav.jackpot, icon: "jackpot" },
    { path: "/responsible-gaming", label: d.platformNav.responsibleGaming, icon: "responsible" },
    { path: "/help", label: d.platformNav.help, icon: "help" },
    { path: "/leaderboard", label: d.platformNav.leaderboard, icon: "leaderboard" },
  ];
  const linkFor = (path: string) => path === "/" ? `/${locale}` : href(path);
  const kind = demoEnabled || isPreview || isDemoSession ? "demo" : "ledger";

  return (
    <aside className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-white/10 bg-[#070c16] py-5 transition-[width] duration-200 lg:flex ${collapsed ? "w-[76px] items-center px-2" : "w-[272px] px-4"}`}>
      <div className={`flex w-full items-center ${collapsed ? "justify-center" : "justify-between gap-2"}`}>
        <Link href={linkFor("/")} aria-label={d.platformNav.home} className="focus-ring rounded-lg px-2 py-2 font-display text-xl font-black tracking-[0.12em] text-white">
          {collapsed ? "B" : "BETX"}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? d.ui.openMenu : d.ui.closeMenu}
          aria-controls="platform-sidebar-links"
          aria-expanded={!collapsed}
          className="focus-ring rounded-lg border border-white/10 p-2 text-slate-300 hover:border-foil/45 hover:text-foil"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d={collapsed ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} />
          </svg>
        </button>
      </div>

      <nav id="platform-sidebar-links" aria-label={d.ui.navigation} className="mt-7 w-full flex-1 overflow-y-auto">
        <div className="space-y-1">
          {primary.map((item) => <SidebarLink key={item.path} item={item} active={activeFor(pathname, item.path)} href={linkFor(item.path)} collapsed={collapsed} />)}
        </div>
        <div className="my-4 border-t border-rule/70" />
        <div className="space-y-1">
          {secondary.map((item) => <SidebarLink key={item.path} item={item} active={activeFor(pathname, item.path)} href={linkFor(item.path)} collapsed={collapsed} />)}
        </div>
      </nav>

      <div className={`mt-4 w-full border-t border-rule/70 pt-4 ${collapsed ? "flex flex-col items-center gap-3" : ""}`}>
        <div className={collapsed ? "" : "mb-3"}>
          <LanguageSwitcher direction="up" />
        </div>
        {collapsed ? (
          user ? (
            <Link href={linkFor("/dashboard")} aria-label={d.platformNav.account} title={user.username} className="focus-ring rounded-xl p-3 text-mint hover:bg-white/[0.05] hover:text-white">
              <Icon name="account" />
            </Link>
          ) : (
            <button type="button" onClick={openWalletConnect} aria-label={d.platformNav.account} title={d.platformNav.account} className="focus-ring rounded-xl p-3 text-mint hover:bg-white/[0.05] hover:text-white">
              <Icon name="account" />
            </button>
          )
        ) : (
          <div className="rounded-xl border border-rule bg-white/[0.025] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="micro text-mint">{user?.username ?? d.platformNav.account}</span>
              <BalanceBadge kind={kind} />
            </div>
            {user ? (
              <p dir="ltr" className="font-display tnum mt-2 text-lg font-bold text-white">{usd(user.balance, locale)}</p>
            ) : (
              <button type="button" onClick={openWalletConnect} className="focus-ring mt-2 w-full rounded-lg border border-foil/30 px-3 py-2 text-start text-xs font-bold text-foil hover:bg-foil/10">
                {d.wc.connectWallet}
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

function SidebarLink({ item, active, href, collapsed }: { item: NavItem; active: boolean; href: string; collapsed: boolean }) {
  return (
    <Link
      href={href}
      aria-label={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      className={`focus-ring flex min-h-11 items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors ${
        active ? "bg-foil/10 text-foil ring-1 ring-inset ring-foil/25" : "text-slate-300 hover:bg-white/[0.045] hover:text-white"
      } ${collapsed ? "justify-center px-0" : ""}`}
    >
      <Icon name={item.icon} />
      {!collapsed ? <span className="truncate">{item.label}</span> : null}
    </Link>
  );
}

export function MobileBottomNavigation() {
  const pathname = usePathname();
  const { d, href, locale } = useI18n();
  const items: NavItem[] = [
    { path: "/", label: d.platformNav.home, icon: "home" },
    { path: "/pools", label: d.platformNav.pools, icon: "pools" },
    { path: "/wheel", label: d.platformNav.wheel, icon: "wheel" },
    { path: "/wallet", label: d.platformNav.wallet, icon: "wallet" },
    { path: "/dashboard", label: d.platformNav.account, icon: "account" },
  ];
  const accountPaths = ["/dashboard", "/referrals", "/history", "/verify", "/treasury", "/jackpot", "/responsible-gaming", "/help", "/leaderboard"];
  const linkFor = (path: string) => path === "/" ? `/${locale}` : href(path);

  return (
    <nav aria-label={d.ui.navigation} className="fixed inset-x-0 bottom-0 z-[70] border-t border-white/10 bg-[#070c16]/95 px-1 pt-2 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.35)] backdrop-blur-xl lg:hidden">
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {items.map((item) => {
          const active = item.path === "/dashboard"
            ? accountPaths.some((path) => activeFor(pathname, path))
            : activeFor(pathname, item.path);
          return (
            <li key={item.path}>
              <Link
                href={linkFor(item.path)}
                aria-current={active ? "page" : undefined}
                className={`focus-ring flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[10px] font-semibold transition-colors ${
                  active ? "text-foil" : "text-slate-300/85"
                }`}
              >
                <Icon name={item.icon} />
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
