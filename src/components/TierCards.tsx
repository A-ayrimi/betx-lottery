"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "./AppProvider";
import { useI18n } from "@/i18n/client";
import { formatCurrency, formatPercent } from "@/lib/format";
import { WINNERS_PER_POOL } from "@/lib/tierMath";
import { isSyntheticNonLiveRound, selectNonLiveRound } from "@/lib/roundSource";
import { ticketGridThemeForTier } from "@/lib/ticketGridThemes";
import type { AppState, RoundState } from "@/lib/types";

interface TierProgress {
  code: string;
  tierNumber: number;
  roundId: number | null;
  sold: number;
  capacity: number;
  remaining: number;
  seedHash: string | null;
  closesAt: string | null;
}

type ProgressStatus = "loading" | "ready" | "unavailable";

type TierCardVariables = CSSProperties & {
  "--tier-card-surface": string;
  "--tier-accent": string;
  "--tier-detail": string;
  "--tier-glow": string;
};

const EMPTY_TIERS: AppState["tiers"] = [];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTierProgress(value: unknown): value is TierProgress {
  if (!isRecord(value)) return false;
  const { code, tierNumber, roundId, sold, capacity, remaining, seedHash, closesAt } = value;
  return (
    typeof code === "string" &&
    typeof tierNumber === "number" &&
    Number.isSafeInteger(tierNumber) &&
    tierNumber > 0 &&
    (roundId === null || (typeof roundId === "number" && Number.isSafeInteger(roundId) && roundId > 0)) &&
    typeof sold === "number" &&
    Number.isSafeInteger(sold) &&
    sold >= 0 &&
    typeof capacity === "number" &&
    Number.isSafeInteger(capacity) &&
    capacity > 0 &&
    sold <= capacity &&
    typeof remaining === "number" &&
    Number.isSafeInteger(remaining) &&
    remaining >= 0 &&
    sold + remaining === capacity &&
    (roundId !== null || (sold === 0 && seedHash === null && closesAt === null)) &&
    (seedHash === null || typeof seedHash === "string") &&
    (closesAt === null || (typeof closesAt === "string" && Number.isFinite(Date.parse(closesAt))))
  );
}

function progressRowsFromApi(
  value: unknown,
  tiers: readonly { code: string; displayOrder: number }[],
): Record<string, TierProgress> | null {
  if (!Array.isArray(value) || value.length !== tiers.length || tiers.length === 0) return null;
  const expected = new Map(tiers.map((tier) => [tier.code, tier.displayOrder]));
  const next: Record<string, TierProgress> = {};

  for (const item of value) {
    if (!isTierProgress(item)) return null;
    if (
      expected.get(item.code) !== item.tierNumber ||
      item.seedHash === "PREVIEW-ONLY" ||
      item.seedHash === "DEMO-ONLY" ||
      Object.prototype.hasOwnProperty.call(next, item.code)
    ) {
      return null;
    }
    next[item.code] = item;
  }

  return Object.keys(next).length === tiers.length ? next : null;
}

function progressFromRound(
  code: string,
  tierNumber: number,
  round: RoundState,
): TierProgress | null {
  const { id, capacity, sold, remaining, tickets } = round;
  if (
    round.tierCode !== code ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    !Number.isSafeInteger(capacity) ||
    capacity <= 0 ||
    !Number.isSafeInteger(sold) ||
    sold < 0 ||
    sold > capacity ||
    remaining !== capacity - sold ||
    tickets.length !== sold ||
    (round.closesAt !== null && !Number.isFinite(Date.parse(round.closesAt)))
  ) {
    return null;
  }

  const slots = new Set<number>();
  for (const ticket of tickets) {
    if (
      !Number.isSafeInteger(ticket.slotNumber) ||
      ticket.slotNumber < 1 ||
      ticket.slotNumber > capacity ||
      slots.has(ticket.slotNumber)
    ) {
      return null;
    }
    slots.add(ticket.slotNumber);
  }

  return {
    code,
    tierNumber,
    roundId: id,
    sold,
    capacity,
    remaining,
    seedHash: round.seedHash ?? null,
    closesAt: round.closesAt ?? null,
  };
}

export function TierCards({ onSelectTier }: { onSelectTier?: (code: string) => void } = {}) {
  const { state, dataModeReady, isDemoSession, isPreview, selectedTierCode, setSelectedTierCode, setToast } = useApp();
  const { d, t, n, locale, href } = useI18n();
  const router = useRouter();
  const tiers = state?.tiers ?? EMPTY_TIERS;
  const [progressStatus, setProgressStatus] = useState<ProgressStatus>("loading");
  const [progress, setProgress] = useState<Record<string, TierProgress>>({});

  useEffect(() => {
    if (isPreview || !tiers.length) return;

    let alive = true;
    let latestRequest = 0;
    const load = async () => {
      const request = ++latestRequest;
      try {
        const res = await fetch("/api/tiers/progress", { cache: "no-store" });
        const payload: unknown = await res.json();
        if (!alive || request !== latestRequest) return;
        const body = isRecord(payload) ? payload : null;
        const next =
          body?.ok === true
            ? progressRowsFromApi(body.tiers, tiers)
            : null;
        if (!res.ok || !next) {
          setProgress({});
          setProgressStatus("unavailable");
          return;
        }
        setProgress(next);
        setProgressStatus("ready");
      } catch {
        if (alive && request === latestRequest) {
          setProgress({});
          setProgressStatus("unavailable");
        }
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 15_000);
    return () => {
      alive = false;
      latestRequest += 1;
      window.clearInterval(id);
    };
  }, [isPreview, tiers]);

  if (!tiers.length) return null;

  const activeRound = dataModeReady ? state?.round ?? null : null;
  const demoProgress: Record<string, TierProgress> = {};
  if (dataModeReady && isPreview) {
    for (const tier of tiers) {
      const round = selectNonLiveRound(state, tier.code, isDemoSession ? "demo" : "preview");
      const row = round ? progressFromRound(tier.code, tier.displayOrder, round) : null;
      if (row) demoProgress[tier.code] = row;
    }
  }
  const visibleProgress = isPreview ? demoProgress : progress;
  const visibleProgressStatus = !dataModeReady
    ? "loading"
    : isPreview
    ? Object.keys(demoProgress).length === tiers.length
      ? "ready"
      : "unavailable"
    : progressStatus;
  const c = d.phase2.tiers;
  const maintenance = Boolean(state?.config?.maintenanceMode ?? state?.config?.maintenance);
  const active = selectedTierCode || state?.round?.tierCode || tiers[0]?.code;

  const selectTier = (code: string) => {
    if (maintenance) {
      setToast(c.actionDisabled);
      return;
    }
    setSelectedTierCode(code);
    if (onSelectTier) {
      onSelectTier(code);
      return;
    }
    document.getElementById("pool")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section id="tiers" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-14 lg:px-8" aria-labelledby="tiers-title">
      <button
        type="button"
        onClick={() => (window.history.length > 1 ? router.back() : router.push(href("/")))}
        className="focus-ring mb-4 inline-flex items-center gap-1.5 text-xs text-neon-2 underline-offset-4 hover:underline"
      >
        <span>←</span>
        <span>{d.compliance.back}</span>
      </button>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="micro text-neon-2">{c.kicker}</p>
        <span
          data-data-mode={isPreview ? "demo" : "live"}
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[10px] font-bold ${
            isPreview
              ? "border-white/20 bg-white/[0.05] text-mint"
              : "border-neon/30 bg-neon/[0.06] text-neon-2"
          }`}
        >
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${isPreview ? "bg-mint" : "bg-neon-2"}`} />
          {isPreview ? d.ui.statusDemo : d.ui.statusOnline}
        </span>
      </div>
      <h2 id="tiers-title" className="mt-4 text-[clamp(2rem,4.6vw,3.4rem)] font-black leading-[1.1] text-white">
        {c.title1}
        <br />
        <span className="gold-text">{c.titleGold}</span>
      </h2>
      <p className="mt-4 max-w-[70ch] text-[15px] leading-8 text-mint">{c.body}</p>

      <div className="mt-7 grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {tiers.map((tier) => {
          const usesActiveRound = Boolean(
            !isPreview &&
              activeRound &&
              !isSyntheticNonLiveRound(activeRound) &&
              tier.code === activeRound.tierCode,
          );
          const live = usesActiveRound ? null : visibleProgress[tier.code];
          const fallback = usesActiveRound && activeRound
            ? { sold: activeRound.sold, capacity: activeRound.capacity }
            : { sold: 0, capacity: tier.capacity };
          const capacity = Math.max(1, live?.capacity ?? fallback.capacity);
          const hasRoundProgress = usesActiveRound || Boolean(live?.roundId);
          const sold = hasRoundProgress
            ? Math.max(0, Math.min(capacity, live?.sold ?? fallback.sold))
            : null;
          const remaining = !hasRoundProgress
            ? null
            : usesActiveRound && activeRound
              ? Math.max(0, capacity - activeRound.sold)
              : live?.remaining ?? null;
          const pct = sold === null ? null : Math.min(100, Math.round((sold / capacity) * 100));
          const priceUsd = tier.priceUsd;
          const prizeAmount = usesActiveRound && activeRound ? activeRound.prize : tier.prize;
          const kyc = tier.displayOrder >= 6 || /diamond|vip/i.test(tier.code);
          const selected = active === tier.code;
          const theme = ticketGridThemeForTier(tier.code);
          const progressMessage = visibleProgressStatus === "loading"
            ? d.ui.statusLoading
            : visibleProgressStatus === "unavailable"
              ? d.ui.statusUnavailable
              : d.phase2.transparency.noRound;
          const themeVariables: TierCardVariables = {
            "--tier-card-surface": theme.surface,
            "--tier-accent": theme.accent,
            "--tier-detail": theme.detail,
            "--tier-glow": theme.glow,
          };

          return (
            <article
              key={tier.code}
              data-tier-theme={theme.key}
              style={themeVariables}
              className={`panel tier-led-card relative flex min-w-0 flex-col rounded-2xl p-4 transition ${
                selected && !maintenance ? "tier-led-card--selected" : ""
              } ${
                selected
                  ? maintenance
                    ? "border-rule bg-white/[0.02] opacity-70"
                    : ""
                  : ""
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="micro break-words" style={{ color: theme.accent }}>{tier.name}</p>
                  <p className="mt-2 text-[10px] text-mint/75">{d.tiers.price}</p>
                  <p dir="ltr" className="mt-0.5 font-display tnum text-2xl font-black text-white sm:text-3xl">
                    {formatCurrency(priceUsd, locale)}
                  </p>
                </div>
              </div>

              {kyc && isPreview ? (
                <p className="mt-3 inline-flex w-fit max-w-full rounded-full border border-foil/35 bg-foil/[0.06] px-2.5 py-1 text-[10px] font-bold leading-4 text-foil">
                  {d.pool.kycDemoTitle}
                </p>
              ) : null}

              <div className="mt-4 rounded-xl border border-rule bg-black/20 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="micro text-neon-2">{c.prizes}</p>
                  <span dir="auto" className="shrink-0 text-[10px] font-bold text-mint">
                    <bdi>{n(WINNERS_PER_POOL)}</bdi> {c.winner}
                  </span>
                </div>
                <p dir="ltr" className="font-display tnum mt-2 text-2xl font-black text-white">{formatCurrency(prizeAmount, locale)}</p>
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between gap-2 text-[11px] text-mint">
                  <span className="micro">{c.liveProgress}</span>
                  {pct === null ? (
                    <span role="status" className="text-foil">{progressMessage}</span>
                  ) : (
                    <span dir="ltr" className="font-display tnum text-foil">{formatPercent(pct / 100, locale)}</span>
                  )}
                </div>
                {pct !== null && sold !== null && remaining !== null ? (
                  <div
                    className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"
                    role="progressbar"
                    aria-label={`${t(c.sold, { n: n(sold) })} / ${d.tiers.capacity}: ${n(capacity)}`}
                    aria-valuemin={0}
                    aria-valuemax={capacity}
                    aria-valuenow={sold}
                    aria-valuetext={`${formatPercent(pct / 100, locale)} · ${t(c.left, { n: n(remaining) })}`}
                  >
                    <div className="h-full rounded-full transition-[width]" style={{ width: `${pct}%`, backgroundColor: theme.accent }} />
                  </div>
                ) : null}
                <div className="mt-2 flex items-start justify-between gap-2 text-[11px]">
                  <span className="min-w-0">
                    <span dir="auto" className="block text-white">
                      {sold === null ? "—" : t(c.sold, { n: n(sold) })}
                    </span>
                    <span dir="auto" className="mt-0.5 block text-[10px] text-mint/70">
                      {d.tiers.capacity}: {n(capacity)}
                    </span>
                  </span>
                  <span dir="auto" className="shrink-0 text-end text-foil">
                    {remaining === null ? "—" : t(c.left, { n: n(remaining) })}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-neon/[0.07] px-1 py-2">
                  <p className="text-[10px] text-neon-2">{c.prizeShare}</p>
                  <p className="font-display tnum text-[11px] font-bold text-white">{formatPercent(tier.prizePercentage / 100, locale)}</p>
                </div>
                <div className="rounded-lg bg-foil/[0.07] px-1 py-2">
                  <p className="text-[10px] text-foil">{c.vaultShare}</p>
                  <p className="font-display tnum text-[11px] font-bold text-white">{formatPercent(tier.treasuryPercentage / 100, locale)}</p>
                </div>
                <div className="rounded-lg bg-white/[0.04] px-1 py-2">
                  <p className="text-[10px] text-mint">{c.siteShare}</p>
                  <p className="font-display tnum text-[11px] font-bold text-white">{formatPercent(tier.adminPercentage / 100, locale)}</p>
                </div>
              </div>

              {kyc && isPreview ? <p className="mt-2 text-[10px] leading-5 text-foil">{d.pool.kycDemoBody}</p> : null}

              <button
                type="button"
                onClick={() => selectTier(tier.code)}
                disabled={maintenance}
                aria-pressed={selected && !maintenance}
                className={`focus-ring mt-auto w-full rounded-xl px-4 py-3 text-[12px] font-bold transition disabled:opacity-60 ${
                  maintenance ? "border border-rule bg-white/[0.03] text-mint" : selected ? "btn-foil" : "btn-neon"
                }`}
              >
                {maintenance ? c.actionDisabled : selected ? c.selected : c.select}
              </button>
            </article>
          );
        })}
      </div>
      <p className="mt-5 rounded-xl border border-rule bg-white/[0.02] px-4 py-3 text-[11px] leading-6 text-mint">
        <span className="me-1 text-foil" aria-hidden="true">◆</span>
        {c.refund}
      </p>
    </section>
  );
}
