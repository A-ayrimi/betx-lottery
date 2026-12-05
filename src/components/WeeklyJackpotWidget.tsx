"use client";

import { useApp } from "./AppProvider";
import { useI18n } from "@/i18n/client";
import { BalanceBadge } from "./BalanceBadge";
import { usd } from "@/lib/format";
import { allocateVault } from "@/lib/vaultAccounts";

export function WeeklyJackpotWidget() {
  const { state, demoEnabled, isPreview } = useApp();
  const { d, locale } = useI18n();
  const c = d.phase2.jackpot;

  const grossCents = Math.max(0, Math.round(Number(state?.vault.totalFees ?? 0) * 100));
  const allocation = allocateVault(grossCents);

  return (
    <section id="jackpot" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8" aria-labelledby="jackpot-title">
      <div className="panel relative overflow-hidden rounded-3xl border-foil/30 bg-foil/[0.04] p-6 sm:p-8">
        <p className="micro text-foil">{c.kicker}</p>
        <div className="mt-4 grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-center">
          <div>
            <h2 id="jackpot-title" className="text-[clamp(1.9rem,4.2vw,3rem)] font-black leading-[1.1] text-white">
              {c.title1}
              <br />
              <span className="gold-text">{c.titleGold}</span>
            </h2>
            <p className="mt-4 max-w-[58ch] text-[14px] leading-8 text-mint">{c.body}</p>
            <p id="jackpot-estimate-note" className="mt-4 text-[11px] leading-6 text-mint/70">{c.note}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-rule bg-black/25 p-4">
              <p className="micro text-neon-2">{c.growthBudget}</p>
              <p dir="ltr" className="mt-2 font-display tnum text-2xl font-black text-white">
                {usd(allocation.jackpotCents / 100, locale)}
              </p>
            </div>
            <div className="rounded-2xl border border-rule bg-black/25 p-4">
              <p className="micro text-foil">{c.settlementStatus}</p>
              <p className="mt-2 text-sm font-bold leading-6 text-white">{c.settlementPending}</p>
            </div>
            <div className="rounded-2xl border border-rule bg-black/25 p-4 sm:col-span-2" aria-describedby="jackpot-estimate-note">
              <p className="flex flex-wrap items-center gap-2 text-foil">
                {c.recordedFees}
                <BalanceBadge kind={demoEnabled || isPreview ? "demo" : "ledger"} />
              </p>
              <div className="mt-2">
                <p dir="ltr" className="font-display tnum text-xl font-bold text-white">{usd(grossCents / 100, locale)}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
