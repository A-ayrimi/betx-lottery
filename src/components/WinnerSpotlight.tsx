"use client";

import { useState } from "react";
import { useApp } from "./AppProvider";
import { useI18n } from "@/i18n/client";
import { formatLtrDate, formatPadded, usd, USD_LTR_PROPS } from "@/lib/format";
import { LtrTemplate } from "./LtrText";
import { LTR_ROUND_KEYS } from "@/lib/ltrCopyKeys";

export function WinnerSpotlight() {
  const { state, setToast, isPreview, isDemoSession } = useApp();
  const { d, n, href, locale } = useI18n();
  const [copied, setCopied] = useState<string | null>(null);
  const winner = state?.winners?.[0] ?? null;
  const demo = isDemoSession || isPreview || state?.config?.live === false;

  if (!winner) {
    return (
      <section className="border-b border-rule/60 bg-[#08120f]">
        <div className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6">
          <p className="micro text-foil">{d.spotlight.kicker}</p>
          <p className="mt-3 max-w-[70ch] text-[15px] leading-8 text-mint">{d.spotlight.empty}</p>
        </div>
      </section>
    );
  }

  const matchedTier =
    state?.tiers.find(
      (tier) =>
        Number(tier.capacity) === Number(winner.capacity) &&
        Number(tier.prize) === Number(winner.prize),
    ) ?? state?.tiers.find((tier) => Number(tier.capacity) === Number(winner.capacity));
  const ticketPrice = Number(matchedTier?.priceUsd ?? state?.config?.ticketPrice ?? 1);
  const vaultShare = Number(
    winner.treasuryContribution ?? matchedTier?.treasury ?? state?.config?.treasuryContributionPerRound ?? 0,
  );
  const platformShare = Number(
    winner.adminGrossRevenue ?? matchedTier?.admin ?? state?.config?.adminGrossRevenuePerRound ?? 0,
  );
  const wallet = winner.winnerWalletAddress || winner.winnerAccount || winner.winnerName;
  const reference = winner.feeTxHash || winner.seedHash || winner.serverSeed || "—";
  const settledAt = winner.drawnAt || winner.openedAt || null;

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setToast(d.spotlight.copied);
    } catch {
      setCopied(null);
    }
  };

  return (
    <section className="relative overflow-hidden border-b border-foil/25 bg-[radial-gradient(circle_at_20%_10%,rgba(233,196,106,0.14),transparent_45%),linear-gradient(120deg,#0b1a14,#07100d)]">
      <div className="guilloche pointer-events-none absolute inset-0 opacity-40" />
      <div className="relative mx-auto max-w-[1240px] px-4 py-12 sm:px-6 lg:py-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="micro text-foil">
            {demo && locale === "fa" ? d.spotlight.demoKicker : d.spotlight.kicker}
          </p>
          {demo ? (
            <span className="micro rounded-full border border-foil/40 bg-foil/10 px-3 py-1.5 font-bold text-foil">
              {d.spotlight.demoBadge}
            </span>
          ) : null}
        </div>
        <h2 className="mt-4 text-[clamp(1.9rem,4.4vw,3.2rem)] font-black leading-[1.15] text-white">
          {d.spotlight.title}
        </h2>
        <p className="mt-3 max-w-[78ch] text-sm leading-7 text-mint">
          <LtrTemplate
            template={d.spotlight.subtitle}
            vars={{
              round: formatPadded(winner.roundId, locale),
              capacity: n(winner.capacity ?? 0),
            }}
            keys={LTR_ROUND_KEYS}
          />
        </p>

        <div className="mt-8 grid gap-4 lg:grid-cols-[1.05fr_0.95fr] [&>*]:min-w-0">
          <div className="panel grain relative overflow-hidden rounded-2xl p-6">
            <div className="guilloche pointer-events-none absolute inset-0 opacity-50" />
            <div className="relative">
              <p className="micro text-mint">{d.spotlight.winner}</p>
              <p
                dir="ltr"
                style={{ unicodeBidi: "isolate" }}
                className="font-display mt-2 whitespace-nowrap text-xl font-bold text-white"
              >
                {winner.winnerAccount || winner.winnerName}
              </p>
              <p
                dir="ltr"
                style={{ unicodeBidi: "isolate" }}
                className="font-display mt-1 whitespace-nowrap break-none text-[12px] text-mint/80"
              >
                {wallet}
              </p>

              <div className="rule-x my-5" />

              <p className="micro text-mint">{d.spotlight.serial}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span
                  dir="ltr"
                  style={{ unicodeBidi: "isolate" }}
                  className="font-display tnum whitespace-nowrap text-lg font-bold text-foil"
                >
                  {winner.winningSerial}
                </span>
                <button
                  type="button"
                  onClick={() => void copy("serial", winner.winningSerial)}
                  className="focus-ring rounded-lg border border-foil/35 px-3 py-1.5 text-[11px] font-bold text-foil hover:bg-foil/10"
                >
                  {copied === "serial" ? d.spotlight.copied : d.spotlight.copy}
                </button>
              </div>

              <div className="mt-6 flex items-end gap-3">
                <span aria-hidden className="font-display text-3xl font-black text-foil">$</span>
                <div>
                  <p className="micro text-mint">{d.spotlight.prize}</p>
                  <p {...USD_LTR_PROPS} className="font-display tnum text-4xl font-black text-neon-2">
                    {usd(winner.prize, locale)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="panel rounded-2xl p-6">
            <p className="micro text-neon-2">{d.spotlight.split}</p>
            <div className="mt-4 space-y-3 text-[13px]">
              {[
                [d.spotlight.splitWinner, winner.prize],
                [d.spotlight.splitVault, vaultShare],
                [d.spotlight.splitPlatform, platformShare],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-center justify-between gap-4 border-b border-rule/50 pb-3 last:border-b-0">
                  <span className="text-mint">{label}</span>
                  <span {...USD_LTR_PROPS} className="font-display tnum font-bold text-white">
                    {usd(Number(value), locale)}
                  </span>
                </div>
              ))}
            </div>

            <div className="rule-x my-5" />
            <p className="micro text-mint">{d.spotlight.reference}</p>
            <div className="mt-3 space-y-2 text-[12px]">
              <p className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-mint">{d.spotlight.settledAt}</span>
                <span dir="ltr" style={{ unicodeBidi: "isolate" }} className="tnum whitespace-nowrap text-white">
                  {formatLtrDate(settledAt)}
                </span>
              </p>
              <p className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-mint">{d.spotlight.txHash}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <span dir="ltr" style={{ unicodeBidi: "isolate" }} className="tnum whitespace-nowrap text-white">
                    {reference}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copy("reference", reference)}
                    className="focus-ring rounded border border-rule px-2 py-0.5 text-[10px] text-foil hover:bg-foil/10"
                  >
                    {copied === "reference" ? d.spotlight.copied : d.spotlight.copy}
                  </button>
                </span>
              </p>
            </div>
            <a
              href={href(`/verify/${winner.roundId}`)}
              className="btn-neon focus-ring mt-5 inline-flex w-full items-center justify-center rounded-xl px-5 py-3 text-sm font-bold"
            >
              {d.spotlight.verify} →
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
