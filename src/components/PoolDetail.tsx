"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useApp } from "./AppProvider";
import { PoolBand } from "./PoolBand";
import { useI18n } from "@/i18n/client";
import { formatCurrency } from "@/lib/format";

export function PoolDetail({ level }: { level: string }) {
  const { state, loading, dataUnavailable, selectedTierCode, setSelectedTierCode } = useApp();
  const { d, href, locale } = useI18n();
  const tier = state?.tiers.find((item) => item.code.toLowerCase() === level.toLowerCase()) ?? null;

  useEffect(() => {
    if (tier && selectedTierCode !== tier.code) setSelectedTierCode(tier.code);
  }, [selectedTierCode, setSelectedTierCode, tier]);

  if (!tier) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-black text-white">{d.platformNav.pools}</h1>
        <p role={dataUnavailable ? "alert" : "status"} className="mt-3 text-sm text-mint">
          {loading ? d.ui.statusLoading : dataUnavailable ? d.errors.unavailable : d.platformNav.noActivePool}
        </p>
        <Link href={href("/pools")} className="btn-neon focus-ring mt-6 inline-flex rounded-xl px-5 py-3 text-sm font-bold">{d.platformNav.pools}</Link>
      </div>
    );
  }

  if (selectedTierCode !== tier.code) {
    return <p role="status" className="mx-auto max-w-3xl px-4 py-16 text-center text-sm text-mint">{d.ui.statusLoading}</p>;
  }

  return (
    <div>
      <header className="mx-auto max-w-[1240px] px-4 pt-10 sm:px-6">
        <Link href={href("/pools")} className="focus-ring text-xs text-neon-2 underline-offset-4 hover:underline">← {d.platformNav.pools}</Link>
        <p className="micro mt-5 text-foil">{d.pool.activeTier}</p>
        <h1 className="mt-2 text-3xl font-black text-white sm:text-4xl">{tier.name}</h1>
        <div className="relative mt-6 overflow-hidden rounded-2xl border border-foil/50 bg-[#05120c] p-5 shadow-[0_0_32px_rgba(233,196,106,0.16)] sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_15%_50%,rgba(16,185,129,0.22),transparent_48%),radial-gradient(circle_at_85%_50%,rgba(233,196,106,0.24),transparent_48%)]"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span
                aria-hidden="true"
                className="relative inline-flex h-12 w-12 shrink-0 animate-bounce items-center justify-center rounded-full border-2 border-[#fef08a]/80 bg-[linear-gradient(135deg,#fef08a_0%,#eab308_45%,#a16207_100%)] text-2xl font-black text-[#1a1200] shadow-[0_6px_20px_rgba(234,179,8,0.45),inset_0_2px_4px_rgba(255,255,255,0.65)]"
              >
                $
              </span>
              <div>
                <p className="text-xs font-extrabold tracking-wide text-foil">
                  {locale === "fa" ? "فرصت ویژه استخر" : "POOL JACKPOT OPPORTUNITY"}
                </p>
                <p className="mt-0.5 text-sm font-black leading-6 text-white sm:text-base">
                  {locale === "fa"
                    ? `تنها با ${formatCurrency(tier.priceUsd, locale)} شرکت کنید و چند برابر پول خود (${formatCurrency((tier.priceUsd * tier.capacity * tier.prizePercentage) / 100, locale)}) را برنده شوید!`
                    : `Enter with just ${formatCurrency(tier.priceUsd, locale)} and win ${formatCurrency((tier.priceUsd * tier.capacity * tier.prizePercentage) / 100, locale)}!`}
                </p>
              </div>
            </div>
            <span className="rounded-full border border-neon/50 bg-neon/15 px-3.5 py-1.5 text-xs font-black text-neon-2">
              {tier.name}
            </span>
          </div>
        </div>
      </header>
      <PoolBand />
    </div>
  );
}
