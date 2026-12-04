"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useApp } from "./AppProvider";
import { PoolBand } from "./PoolBand";
import { useI18n } from "@/i18n/client";

export function PoolDetail({ level }: { level: string }) {
  const { state, loading, dataUnavailable, selectedTierCode, setSelectedTierCode } = useApp();
  const { d, href } = useI18n();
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
      </header>
      <PoolBand />
    </div>
  );
}
