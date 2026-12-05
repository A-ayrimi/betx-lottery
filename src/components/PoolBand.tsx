"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { useApp } from "./AppProvider";
import { formatCurrency, formatPadded, formatPercent, USD_LTR_PROPS } from "@/lib/format";
import { payoutVars } from "@/lib/payoutCopy";
import { LTR_PAYOUT_KEYS } from "@/lib/ltrCopyKeys";
import { LtrTemplate } from "./LtrText";
import { useI18n } from "@/i18n/client";
import { BalanceBadge } from "./BalanceBadge";
import { GoldDollars3D } from "./GoldDollars3D";
import { burstDollars, burstFrom } from "@/lib/dollarFx";
import type { RoundState } from "@/lib/types";
import { TicketDetailModal, type TicketView } from "./TicketDetails";
import { RoundCountdown } from "./RoundCountdown";
import { isSyntheticNonLiveRound, selectNonLiveRound } from "@/lib/roundSource";
import { deriveTicketSelectionSummary, pickRandomSlots } from "@/lib/ticketSelection";
import { SignatureTicketGrid } from "./SignatureTicketGrid";

type PurchaseConfirm = { count: number; cost: number; btn?: HTMLElement; slots?: number[] };
type TicketQuantity = 1 | 3 | 5;
type TierRoundResult = {
  tierCode: string;
  requestId: number;
  status: "ready" | "unavailable";
  round: RoundState | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRoundStateForTier(value: unknown, tierCode: string): value is RoundState {
  if (!isRecord(value) || value.tierCode !== tierCode) return false;
  const {
    id,
    tierId,
    status,
    capacity,
    sold,
    remaining,
    closesAt,
    priceUsd,
    prize,
    fee,
    treasuryContribution,
    adminGrossRevenue,
    seedHash,
    tickets,
  } = value;
  if (
    typeof id !== "number" ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof tierId !== "number" ||
    !Number.isSafeInteger(tierId) ||
    tierId <= 0 ||
    typeof status !== "string" ||
    typeof capacity !== "number" ||
    !Number.isSafeInteger(capacity) ||
    capacity <= 0 ||
    typeof sold !== "number" ||
    !Number.isSafeInteger(sold) ||
    sold < 0 ||
    sold > capacity ||
    typeof remaining !== "number" ||
    !Number.isSafeInteger(remaining) ||
    remaining !== capacity - sold ||
    (closesAt !== null && (typeof closesAt !== "string" || !Number.isFinite(Date.parse(closesAt)))) ||
    (priceUsd !== null && (typeof priceUsd !== "number" || !Number.isFinite(priceUsd) || priceUsd <= 0)) ||
    typeof prize !== "number" ||
    !Number.isFinite(prize) ||
    prize < 0 ||
    typeof fee !== "number" ||
    !Number.isFinite(fee) ||
    fee < 0 ||
    (treasuryContribution !== null &&
      (typeof treasuryContribution !== "number" || !Number.isFinite(treasuryContribution) || treasuryContribution < 0)) ||
    (adminGrossRevenue !== null &&
      (typeof adminGrossRevenue !== "number" || !Number.isFinite(adminGrossRevenue) || adminGrossRevenue < 0)) ||
    (seedHash !== null && typeof seedHash !== "string") ||
    !Array.isArray(tickets) ||
    tickets.length !== sold
  ) {
    return false;
  }

  const slots = new Set<number>();
  for (const ticket of tickets) {
    if (!isRecord(ticket)) return false;
    const { id: ticketId, serial, slotNumber, username, kind, mine } = ticket;
    if (
      typeof ticketId !== "number" ||
      !Number.isSafeInteger(ticketId) ||
      typeof serial !== "string" ||
      typeof slotNumber !== "number" ||
      !Number.isSafeInteger(slotNumber) ||
      slotNumber < 1 ||
      slotNumber > capacity ||
      slots.has(slotNumber) ||
      typeof username !== "string" ||
      typeof kind !== "string" ||
      typeof mine !== "boolean"
    ) {
      return false;
    }
    slots.add(slotNumber);
  }

  return true;
}

export function PoolBand() {
  const { state, loading, dataModeReady, dataUnavailable, demoEnabled, isDemoSession, isPreview, buy, setToast, openWalletConnect, selectedTierCode } = useApp();
  const { d, t, n, ago, dir, locale, href } = useI18n();
  const barRef = useRef<HTMLDivElement>(null);
  const buyControlsRef = useRef<HTMLDivElement>(null);
  const lastSold = useRef<number | null>(null);
  const lastTierFocus = useRef("");
  const purchaseInFlightRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [tierRoundResult, setTierRoundResult] = useState<TierRoundResult | null>(null);
  const [tierRoundRefresh, setTierRoundRefresh] = useState(0);
  const [inspectTicket, setInspectTicket] = useState<TicketView | null>(null);
  const [confirmPurchase, setConfirmPurchase] = useState<PurchaseConfirm | null>(null);
  const [selectedSlots, setSelectedSlots] = useState<number[]>([]);
  const [ticketQuantity, setTicketQuantity] = useState<TicketQuantity>(1);

  const tiers = state?.tiers ?? [];
  const defaultRound = state?.round;
  const activeTierCode = selectedTierCode || defaultRound?.tierCode || tiers[0]?.code || "starter_1";
  const selectedTier = tiers.find((tier) => tier.code === activeTierCode);
  const demoTierRound =
    dataModeReady && isPreview
      ? selectNonLiveRound(state, activeTierCode, isDemoSession ? "demo" : "preview")
      : null;
  const usesDefaultRound = Boolean(
    !isPreview &&
      defaultRound &&
      !isSyntheticNonLiveRound(defaultRound) &&
      activeTierCode === defaultRound.tierCode,
  );
  const [roundQuery, setRoundQuery] = useState({ tierCode: activeTierCode, refresh: tierRoundRefresh, id: 0 });
  if (roundQuery.tierCode !== activeTierCode || roundQuery.refresh !== tierRoundRefresh) {
    setRoundQuery({ tierCode: activeTierCode, refresh: tierRoundRefresh, id: roundQuery.id + 1 });
  }
  const currentTierResult =
    tierRoundResult?.requestId === roundQuery.id ? tierRoundResult : null;
  const roundLoading = !dataModeReady || (!usesDefaultRound && !isPreview && !currentTierResult);
  const roundUnavailable =
    dataModeReady &&
    ((!usesDefaultRound && !isPreview && currentTierResult?.status === "unavailable") ||
      Boolean(state && isPreview && !demoTierRound));
  const roundCandidate = !dataModeReady
    ? null
    : isPreview
      ? demoTierRound
      : usesDefaultRound
        ? defaultRound
        : currentTierResult?.status === "ready"
          ? currentTierResult.round
          : null;
  const invalidRound = roundCandidate !== null && !isRoundStateForTier(roundCandidate, activeTierCode);
  const round = roundCandidate && !invalidRound ? roundCandidate : null;
  const roundDataUnavailable = roundUnavailable || invalidRound;
  const roundCapacity = round?.capacity;
  const roundTickets = round?.tickets;
  const availableSlots = useMemo(() => {
    if (roundCapacity == null) return [];
    const occupied = new Set((roundTickets ?? []).map((ticket) => ticket.slotNumber));
    return Array.from({ length: roundCapacity }, (_, index) => index + 1).filter((slot) => !occupied.has(slot));
  }, [roundCapacity, roundTickets]);
  const availableSlotSet = useMemo(() => new Set(availableSlots), [availableSlots]);
  const sold = round?.sold ?? 0;
  const capacity = round?.capacity ?? selectedTier?.capacity ?? 1;
  const remaining = Math.max(0, capacity - sold);
  const activeTicketQuantity: TicketQuantity =
    ticketQuantity > remaining ? (remaining >= 3 ? 3 : 1) : ticketQuantity;
  const ticketPrice = selectedTier?.priceUsd ?? state?.config.ticketPrice ?? 1;
  const selectionSummary = deriveTicketSelectionSummary(
    selectedSlots,
    availableSlotSet,
    activeTicketQuantity,
    remaining,
    ticketPrice,
  );
  const displayPrize = round?.prize ?? selectedTier?.prize ?? state?.config.prizePerRound ?? 0;
  const payout = payoutVars(
    selectedTier ?? {
      priceUsd: ticketPrice,
      capacity,
      prize: displayPrize,
      treasury: round?.treasuryContribution ?? state?.config.treasuryContributionPerRound ?? 0,
      admin: state?.config.adminGrossRevenuePerRound ?? 0,
    },
    locale
  );
  const maintenance = Boolean(state?.config?.maintenanceMode ?? state?.config?.maintenance);
  const paused = maintenance;
  const selectionTier = useRef(activeTierCode);

  useEffect(() => {
    if (selectionTier.current !== activeTierCode) {
      selectionTier.current = activeTierCode;
      setSelectedSlots([]);
      setTicketQuantity(1);
      return;
    }
    setSelectedSlots((current) => {
      const next = current.filter((slot) => availableSlotSet.has(slot)).slice(0, activeTicketQuantity);
      return next.length === current.length && next.every((slot, index) => slot === current[index]) ? current : next;
    });
  }, [activeTierCode, availableSlotSet, activeTicketQuantity]);

  // every real sale (anyone's) throws spinning gold dollars out of the progress bar
  useEffect(() => {
    const prev = lastSold.current;
    lastSold.current = sold;
    const bar = barRef.current;
    if (prev === null || sold <= prev || !bar) return;
    const r = bar.getBoundingClientRect();
    const frac = Math.min(1, sold / capacity);
    const x = dir === "rtl" ? r.right - r.width * frac : r.left + r.width * frac;
    burstDollars({ x, y: r.top + r.height / 2, count: Math.min(10, 3 + (sold - prev) * 2), power: 0.6 });
  }, [sold, capacity, dir]);

  useEffect(() => {
    if (!activeTierCode || usesDefaultRound || isPreview) {
      return;
    }

    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch(`/api/rounds/state?tierCode=${encodeURIComponent(activeTierCode)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload: unknown = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok || !isRecord(payload) || payload.ok !== true) {
          setTierRoundResult({ tierCode: activeTierCode, requestId: roundQuery.id, status: "unavailable", round: null });
          return;
        }
        if (payload.round === null) {
          setTierRoundResult({ tierCode: activeTierCode, requestId: roundQuery.id, status: "ready", round: null });
          return;
        }
        if (!isRoundStateForTier(payload.round, activeTierCode) || isSyntheticNonLiveRound(payload.round)) {
          setTierRoundResult({ tierCode: activeTierCode, requestId: roundQuery.id, status: "unavailable", round: null });
          return;
        }
        setTierRoundResult({ tierCode: activeTierCode, requestId: roundQuery.id, status: "ready", round: payload.round });
      } catch {
        if (!controller.signal.aborted) {
          setTierRoundResult({ tierCode: activeTierCode, requestId: roundQuery.id, status: "unavailable", round: null });
        }
      }
    })();

    return () => controller.abort();
  }, [activeTierCode, isPreview, roundQuery.id, usesDefaultRound]);

  const goToWallet = () => {
    const wallet = document.getElementById("wallet");
    if (!wallet) return;
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#wallet`);
    wallet.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    if (!selectedTierCode || lastTierFocus.current === selectedTierCode) return;
    lastTierFocus.current = selectedTierCode;
    const buyControls = buyControlsRef.current;
    if (!buyControls) return;
    const id = window.setTimeout(() => {
      buyControls.scrollIntoView({ behavior: "smooth", block: "start" });
      buyControls.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    }, 120);
    return () => window.clearTimeout(id);
  }, [selectedTierCode]);

  const purchase = async (count: number, btn?: HTMLElement, slots?: number[]) => {
    if (paused) {
      setToast(maintenance ? d.ui.statusMaintenance : d.wc.demoBadge);
      return;
    }
    if (!round) {
      setToast(d.errors.noActiveRound);
      return;
    }
    if (!state?.user) {
      openWalletConnect();
      return;
    }
    const tickets = Math.min(count, remaining);
    if (tickets <= 0) return;
    if (slots && tickets !== slots.length) {
      setToast(d.errors.slotUnavailable);
      return;
    }
    const cost = tickets * ticketPrice;
    if (Number(state.user.balance) < cost) {
      setToast(t(d.errors.insufficient, { n: n(tickets), cost: formatCurrency(cost, locale) }));
      goToWallet();
      return;
    }
    setConfirmPurchase({ count: tickets, cost, btn, slots });
  };

  const chooseQuantity = (count: TicketQuantity) => {
    setTicketQuantity(count);
    setSelectedSlots((current) => current.slice(0, count));
  };

  const clearSelection = () => setSelectedSlots([]);

  const toggleSlot = (slot: number) => {
    if (selectedSlots.includes(slot)) {
      setSelectedSlots((current) => current.filter((selected) => selected !== slot));
      return;
    }
    if (selectedSlots.length >= activeTicketQuantity) {
      setToast(t(d.pool.selectionLimit, { n: n(activeTicketQuantity) }));
      return;
    }
    setSelectedSlots((current) => [...current, slot].sort((a, b) => a - b));
  };

  const quickPick = () => {
    try {
      setSelectedSlots(pickRandomSlots(availableSlots, Math.min(activeTicketQuantity, remaining)));
    } catch (error) {
      console.error("Quick ticket selection failed", error);
      setToast(d.pool.quickPickUnavailable);
    }
  };

  const purchaseSelected = (btn: HTMLElement) => {
    if (!selectionSummary.canContinue) return;
    void purchase(selectionSummary.selectedCount, btn, selectedSlots);
  };

  const confirmPurchaseNow = async () => {
    if (!confirmPurchase || purchaseInFlightRef.current) return;
    purchaseInFlightRef.current = true;
    const pending = confirmPurchase;
    setBusy(true);
    let res;
    try {
      res = await buy(pending.count, activeTierCode, pending.slots);
    } finally {
      purchaseInFlightRef.current = false;
      setBusy(false);
      setConfirmPurchase(null);
      setTierRoundRefresh((version) => version + 1);
    }
    if (res === true || (typeof res === "object" && res !== null)) setSelectedSlots([]);
    if (res === "insufficient") {
      goToWallet();
      return;
    }
    if (res === true) burstFrom(pending.btn, { count: 4 + pending.count, power: 0.75 });
  };

  const mine = round?.tickets.filter((x) => x.mine).length ?? 0;
  const pct = (k: number) =>
    formatPercent(Math.min(k, capacity) / capacity, locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  if (!state || !round || !dataModeReady) {
    const message = !dataModeReady || loading || roundLoading
      ? d.vaultChart.loading
      : dataUnavailable || roundDataUnavailable
      ? d.errors.unavailable
      : demoEnabled && !state
        ? d.wc.demoBadge
        : d.errors.noActiveRound;
    return (
      <section id="pool" className="relative px-4 py-14 sm:px-6 lg:py-20">
        <div className="panel mx-auto max-w-[1240px] rounded-2xl px-6 py-10 text-center text-sm text-mint" role={dataUnavailable ? "alert" : "status"}>
          {message}
        </div>
      </section>
    );
  }

  const commitmentHash =
    !isPreview && round.seedHash && /^[0-9a-f]{64}$/i.test(round.seedHash)
      ? round.seedHash
      : null;
  const showRoundStatus = paused || isPreview || round.status !== "OPEN";
  const activity = state.activity.filter((item) => item.roundId === round.id);
  const roundLabel = isPreview
    ? t(d.ui.soldLeft, { sold: n(sold), left: n(remaining) })
    : t(d.ui.roundPool, { round: formatPadded(round.id, locale), sold: n(sold), capacity: n(capacity) });

  return (
    <section id="pool" className="relative">
      <div className="h-px w-full bg-[linear-gradient(90deg,transparent,rgba(233,196,106,0.55),transparent)]" />
      <div className="relative overflow-hidden bg-[#08120f]">
        <div className="guilloche pointer-events-none absolute inset-0 opacity-70" />
        <div className="grain absolute inset-0" />
        <GoldDollars3D count={18} seed={21} side="both" className="z-0 opacity-70" />

        <div className="relative z-10 mx-auto max-w-[1240px] px-4 py-14 sm:px-6 lg:py-20">
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div>
              <p className="micro flex flex-wrap items-center gap-2 text-foil">
                <span dir="auto">
                  {roundLabel}
                </span>
                {showRoundStatus ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-foil/40 bg-foil/[0.08] px-2.5 py-1 text-foil">
                    <span className={`h-1.5 w-1.5 rounded-full ${paused || isPreview ? "bg-foil" : "live-dot bg-neon-2"}`} />
                    {maintenance ? d.ui.statusMaintenance : isPreview ? d.ui.statusDemo : d.pool.autoDraw}
                  </span>
                ) : null}
              </p>
              <h2 className="mt-4 text-[clamp(2.1rem,5.4vw,3.9rem)] font-black leading-[1.08] text-white">
                {paused ? (
                  <span className="text-foil">
                    {isPreview ? d.wc.demoBadge : d.ui.statusMaintenance} · {roundLabel}
                  </span>
                ) : (
                  <>
                    {d.pool.titleBefore} <span className="neon-text font-display tnum">{n(remaining)}</span>{" "}
                    {d.pool.titleAfter}
                  </>
                )}
              </h2>
              <p className="mt-4 max-w-[58ch] text-[15px] leading-8 text-mint">
                <LtrTemplate template={d.pool.body} vars={payout} keys={LTR_PAYOUT_KEYS} />
              </p>
              {remaining === 0 || (round.closesAt !== null && Number.isFinite(Date.parse(round.closesAt))) ? (
                <RoundCountdown
                  target={round.closesAt ? Date.parse(round.closesAt) : 0}
                  capacityReached={remaining === 0}
                  showWindow={false}
                />
              ) : (
                <p role="status" className="mt-4 text-sm text-mint">{d.myTickets.noCountdown}</p>
              )}
            </div>

              <div className="flex items-end gap-6">
                <div>
                  <p className="micro text-mint">{d.phase2.tiers.prizes}</p>
                  <p
                    {...USD_LTR_PROPS}
                    className="font-display tnum text-[clamp(2.4rem,6vw,3.6rem)] font-bold leading-none text-white"
                  >
                    {formatCurrency(displayPrize, locale)}
                  </p>
                </div>
                <div className="hidden h-14 w-px bg-rule sm:block" />
                <div>
                  <p className="micro text-mint">{d.pool.price}</p>
                  <p
                    {...USD_LTR_PROPS}
                    className="font-display tnum text-[clamp(2.4rem,6vw,3.6rem)] font-bold leading-none text-foil"
                  >
                    {formatCurrency(ticketPrice, locale)}
                  </p>
                </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-foil/25 bg-black/20 px-5 py-4">
              <span className="micro text-neon-2">{d.pool.activeTier}</span>
              <span className="rounded-full border border-foil/35 bg-foil/[0.08] px-3 py-1 text-sm font-bold text-foil">
                {selectedTier?.name ?? activeTierCode}
              </span>
              <span {...USD_LTR_PROPS} className="font-display tnum text-lg font-bold text-white">
                {formatCurrency(ticketPrice, locale)}
              </span>
              <span className="text-[12px] text-mint">{d.pool.buyHere}</span>
            </div>

          {/* ticket grid and purchase controls */}
          <SignatureTicketGrid
            tierCode={activeTierCode}
            capacity={capacity}
            remaining={remaining}
            tickets={roundTickets ?? []}
            selectedSlots={selectedSlots}
            quantity={activeTicketQuantity}
            ticketPrice={ticketPrice}
            disabled={paused}
            onToggle={toggleSlot}
            onInspect={(ticket) => {
              setInspectTicket({
                serial: ticket.serial,
                  roundId: round.id,
                kind: activeTierCode.toUpperCase(),
                tierCode: activeTierCode,
                tierName: selectedTier?.name ?? activeTierCode,
              });
            }}
          >
            <div ref={buyControlsRef} tabIndex={-1} className="scroll-mt-28">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="micro text-neon-2">{d.pool.boostKicker}</p>
                  <h3 className="mt-2 text-xl font-black text-white">{d.pool.quantityTitle}</h3>
                </div>
                <div className="grid grid-cols-3 gap-2.5 sm:flex" role="group" aria-label={d.pool.quantityTitle}>
                  {([1, 3, 5] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      disabled={busy || remaining < c || paused}
                      aria-busy={busy}
                      aria-pressed={activeTicketQuantity === c}
                      aria-label={t(d.pool.selectQuantity, { n: n(c) })}
                      onClick={() => chooseQuantity(c)}
                      className={`focus-ring min-h-12 w-full rounded-2xl px-2 py-3 font-bold disabled:opacity-50 sm:w-auto sm:px-6 sm:py-4 ${
                        activeTicketQuantity === c ? "btn-foil" : "btn-neon"
                      }`}
                    >
                      <span dir={dir} className="font-display tnum">
                        {t(d.pool.boostLabel, { n: n(c), amount: formatCurrency(ticketPrice * c, locale) })}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
                <button type="button" disabled={busy || remaining === 0 || paused} onClick={quickPick} className="focus-ring min-h-11 rounded-xl border border-neon/40 px-4 py-2 text-sm font-bold text-neon-2 disabled:opacity-50">
                  {d.pool.quickPick}
                </button>
                <button type="button" disabled={selectedSlots.length === 0 || busy} onClick={clearSelection} className="focus-ring min-h-11 rounded-xl border border-rule px-4 py-2 text-sm font-bold text-mint disabled:opacity-50">
                  {d.pool.clearSelection}
                </button>
                <button
                  type="button"
                  disabled={busy || remaining < activeTicketQuantity || paused || !selectionSummary.canContinue}
                  aria-busy={busy}
                  onClick={(e) => purchaseSelected(e.currentTarget)}
                  className="focus-ring btn-foil col-span-2 min-h-12 rounded-xl px-5 py-2.5 font-bold disabled:opacity-50 sm:col-span-1"
                >
                  {selectionSummary.selectedCount === 0
                    ? d.pool.selectTicketToContinue
                    : t(d.pool.purchaseSelected, {
                        n: n(selectionSummary.selectedCount),
                        amount: formatCurrency(selectionSummary.total, locale),
                      })}
                </button>
              </div>
              <p className="mt-3 text-sm leading-7 text-mint">{d.pool.selectionNote}</p>
              <p className="mt-3 text-sm leading-7 text-mint">
                {d.pool.boostBody}{" "}
                {state?.user ? (
                  <span className="text-white">
                    {d.pool.balance}{" "}
                    <span dir="ltr" className="font-display tnum text-neon-2">
                      {formatCurrency(state.user.balance, locale)}
                    </span>{" "}
                    <BalanceBadge kind={demoEnabled || isPreview ? "demo" : "ledger"} />
                  </span>
                ) : null}{" "}
                <Link href={href("/wallet")} className="text-foil underline-offset-4 hover:underline">
                  {d.pool.topUp}
                </Link>
              </p>
              {isPreview && (selectedTier?.displayOrder ?? 0) >= 6 ? (
                <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-foil/30 bg-foil/10 px-3 py-1 text-[11px] text-foil" dir={dir}>
                  <span aria-hidden="true">✓</span>
                  <bdi>{d.pool.kycDemoTitle}</bdi>
                  <span className="text-foil/80">·</span>
                  <bdi>{d.pool.kycDemoBody}</bdi>
                </p>
              ) : null}
            </div>
          </SignatureTicketGrid>

          {/* progress + urgency */}
          <div className="mt-8">
            <div
              ref={barRef}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={capacity}
              aria-valuenow={sold}
              aria-label={roundLabel}
              className="h-3 w-full overflow-hidden rounded-full border border-rule bg-black/40"
            >
              <motion.div
                className="h-full rounded-full bg-[linear-gradient(90deg,#0b6b48,#10e28e_45%,#e9c46a)]"
                initial={{ width: 0 }}
                whileInView={{ width: `${(sold / capacity) * 100}%` }}
                viewport={{ once: true }}
                transition={{ duration: 1.05, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="micro text-mint">
                {t(d.ui.soldLeft, { sold: n(sold), left: n(remaining) })}
                {commitmentHash ? (
                  <span className="ms-3 normal-case tracking-normal text-mint/60" title={d.ui.fairHashTitle} dir="auto">
                    · {d.pool.fairHash} <span dir="ltr">{commitmentHash.slice(0, 16)}…</span>
                  </span>
                ) : null}
              </p>
              <p dir="auto" className="flex items-center gap-2 text-[13px] text-foil">
                <span className={`h-2 w-2 rounded-full bg-foil ${paused ? "" : "live-dot"}`} />
                {paused ? d.ui.statusMaintenance : remaining <= 5 ? d.pool.hot : d.pool.cool}
              </p>
            </div>
          </div>

          {/* honest odds — informed choice instead of pressure */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rule bg-black/25 px-5 py-4">
            <div className="flex items-center gap-4">
              <span dir="ltr" className="font-display tnum text-3xl font-bold text-foil">{n(mine)}</span>
              <div>
                <p className="micro text-mint">{d.pool.yourTickets}</p>
                <p className="mt-1 text-sm text-white">
                  {mine > 0 ? t(d.pool.yourChance, { n: n(mine), capacity: n(capacity), p: pct(mine) }) : d.pool.noTickets}
                </p>
              </div>
            </div>
            <p className="text-[12px] text-mint">{t(d.pool.perTicket, { capacity: n(capacity), p: pct(1) })}</p>
          </div>

          <div className="relative z-20 mt-8 overflow-hidden rounded-2xl border border-foil/25 bg-[#0c1713] p-6 shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
            <p className="micro text-foil">{d.pool.moneyKicker}</p>
            <ul className="mt-4 space-y-3 text-sm leading-7 text-mint">
              {[d.pool.money1, d.pool.money2, d.pool.money3].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <span className="text-foil">◆</span>
                  <span><LtrTemplate template={line} vars={payout} keys={LTR_PAYOUT_KEYS} /></span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() =>
                setToast(
                  paused ? d.pool.transparencyDemo : state?.config.live ? d.pool.transparencyLive : d.pool.transparencyDemo,
                )
              }
              className="focus-ring mt-5 w-full rounded-xl border border-foil/30 px-5 py-3 text-xs text-foil transition-colors hover:bg-foil/10"
            >
              {d.pool.transparency}
            </button>
          </div>

          {/* Round-scoped activity; demo entries stay explicitly labeled. */}
          <div className="mt-6 overflow-hidden rounded-2xl border border-rule bg-black/20">
            <p className="micro flex items-center gap-2 border-b border-rule px-5 py-3 text-mint">
              <span className={`h-1.5 w-1.5 rounded-full ${paused || isPreview ? "bg-foil" : "live-dot bg-neon-2"}`} />
              {d.activity.kicker}
              {isPreview ? (
                <span className="ms-auto rounded-full border border-foil/30 px-2 py-0.5 text-[9px] text-foil">
                  {d.ui.statusDemo}
                </span>
              ) : null}
            </p>
            {activity.length === 0 ? (
              <p className="px-5 py-4 text-sm text-mint">{d.activity.empty}</p>
            ) : (
              <ul className="grid gap-px bg-rule/40 sm:grid-cols-2">
                {activity.slice(0, 6).map((a, index) => (
                  <li key={`${a.type}-${a.id ?? "na"}-${a.at ?? "na"}-${index}`} className="flex items-center justify-between gap-3 bg-[#08120f] px-5 py-3 text-[13px]">
                    <span className={a.type === "prize" ? "text-foil" : "text-mint"}>
                      {a.type === "prize"
                          ? t(d.activity.won, { user: a.user, amount: formatCurrency(a.amount, locale) })
                        : typeof a.ticketCount === "number" && Number.isSafeInteger(a.ticketCount) && a.ticketCount > 0
                          ? t(d.activity.bought, { user: a.user, n: n(a.ticketCount) })
                          : `${a.user} · ${formatCurrency(a.amount, locale)}`}
                    </span>
                    <span className="shrink-0 text-[11px] text-mint/60">{ago(a.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
      </div>
      <div className="h-px w-full bg-[linear-gradient(90deg,transparent,rgba(233,196,106,0.55),transparent)]" />
      {inspectTicket ? <TicketDetailModal ticket={inspectTicket} onClose={() => setInspectTicket(null)} /> : null}
      {selectionSummary.selectedCount > 0 && !confirmPurchase ? (
        <div
          role="region"
          aria-label={d.pool.confirmTitle}
          className="fixed inset-x-3 bottom-20 z-30 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-neon/40 bg-[#050f0a]/95 px-4 py-3 shadow-2xl backdrop-blur-md lg:bottom-6"
        >
          <button
            type="button"
            disabled={busy}
            onClick={clearSelection}
            className="focus-ring rounded-xl border border-rule px-3 py-2 text-xs font-bold text-mint disabled:opacity-50"
          >
            {d.pool.clearSelection}
          </button>
          <button
            type="button"
            disabled={busy || remaining < activeTicketQuantity || paused || !selectionSummary.canContinue}
            aria-busy={busy}
            onClick={(e) => purchaseSelected(e.currentTarget)}
            className="focus-ring btn-foil min-h-11 flex-1 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
          >
            {t(d.pool.purchaseSelected, {
              n: n(selectionSummary.selectedCount),
              amount: formatCurrency(selectionSummary.total, locale),
            })}
          </button>
        </div>
      ) : null}
      {confirmPurchase ? (
        <div className="fixed inset-0 z-[130] flex items-start justify-center overflow-y-auto bg-black/70 px-4 py-6 sm:py-10 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="purchase-confirm-title">
          <div className="panel w-full max-w-lg rounded-3xl p-6 sm:p-7">
            <p className="micro text-neon-2">{d.pool.buyHere}</p>
            <h3 id="purchase-confirm-title" className="mt-2 text-2xl font-black text-white">{d.pool.confirmTitle}</h3>
            <p className="mt-2 text-sm leading-7 text-mint">{d.pool.confirmBody}</p>
            <div className="mt-5 space-y-3 rounded-2xl border border-rule bg-black/20 p-4 text-sm">
              <div className="flex items-center justify-between gap-3"><span className="text-mint">{d.pool.confirmTier}</span><span className="font-bold text-white">{selectedTier?.name ?? activeTierCode}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-mint">{d.pool.confirmTickets}</span><span {...USD_LTR_PROPS} className="font-display tnum font-bold text-white">{n(confirmPurchase.count)}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-mint">{d.pool.confirmTotal}</span><span {...USD_LTR_PROPS} className="font-display tnum font-bold text-foil">{formatCurrency(confirmPurchase.cost, locale)}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-mint">{d.pool.confirmWalletBalance}</span><span {...USD_LTR_PROPS} className="font-display tnum font-bold text-neon-2">{formatCurrency(state.user?.balance ?? 0, locale)}</span></div>
              <div className="flex items-start justify-between gap-3"><span className="text-mint">{d.pool.confirmTreasury}</span><span {...USD_LTR_PROPS} className="max-w-[60%] break-all text-right font-display text-xs text-white">{state.vault.adminWallet}</span></div>
            </div>
            {isPreview && selectedTier && selectedTier.displayOrder >= 6 ? (
              <div className="mt-4 rounded-xl border border-foil/30 bg-foil/[0.08] px-4 py-3 text-[13px] leading-6 text-foil">
                <p className="font-bold">{d.pool.kycDemoTitle}</p>
                <p className="mt-1 text-foil/90">{d.pool.kycDemoBody}</p>
              </div>
            ) : null}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" onClick={() => setConfirmPurchase(null)} disabled={busy} className="focus-ring rounded-xl border border-rule bg-white/[0.03] px-5 py-3 text-sm font-bold text-mint transition hover:text-white disabled:opacity-60">{d.pool.confirmCancel}</button>
              <button type="button" onClick={() => void confirmPurchaseNow()} disabled={busy} aria-busy={busy} className="btn-foil focus-ring rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-60">{d.pool.confirmBuy}</button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
