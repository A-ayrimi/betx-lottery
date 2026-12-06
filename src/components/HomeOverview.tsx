"use client";

import Link from "next/link";
import { useApp } from "./AppProvider";
import { BalanceBadge } from "./BalanceBadge";
import { useI18n } from "@/i18n/client";
import { PromoVideo } from "./PromoVideo";
import { payoutVars } from "@/lib/payoutCopy";
import { formatLtrDate, formatNumber, usd } from "@/lib/format";

export function HomeOverview() {
  const { state, demoEnabled, isPreview, isDemoSession, loading, dataUnavailable } = useApp();
  const { d, href, locale, n } = useI18n();
  const viewState = dataUnavailable ? null : state;
  const round = viewState?.round ?? null;
  const tier = viewState?.tiers.find((item) => item.code === round?.tierCode) ?? null;
  const capacity = round?.capacity ?? null;
  const sold = round?.sold ?? null;
  const remaining = round?.remaining ?? null;
  const demo = demoEnabled || isPreview || isDemoSession || state?.config?.live === false;
  const allocation = round && round.priceUsd !== null
    ? payoutVars({
      priceUsd: round.priceUsd,
      capacity: round.capacity,
      prize: round.prize,
      treasury: round.treasuryContribution ?? 0,
      admin: round.adminGrossRevenue ?? 0,
    }, locale)
    : null;
  const winner = viewState?.winners?.find((item) => {
    const proofAvailable = Boolean(
    item.seedHash &&
    /^[0-9a-f]{64}$/i.test(item.seedHash) &&
    item.serverSeed &&
    item.winningSerial &&
    item.winningSerial !== "-" &&
    item.drawnAt,
    );
    return proofAvailable && Boolean(item.approvedAt && item.settledAt);
  }) ?? null;
  const ledgerAvailable = viewState?.vault.ledgerStatus === "verified";
  const status = dataUnavailable
    ? d.ui.statusUnavailable
    : loading
      ? d.ui.statusLoading
      : !viewState
        ? d.ui.statusUnavailable
        : demo
          ? d.ui.statusDemo
          : d.ui.statusOnline;
  const progress = capacity && sold !== null
    ? Math.min(100, Math.round((sold / Math.max(1, capacity)) * 100))
    : 0;

  return (
    <div className="betx-home overflow-hidden bg-[#070c16] text-[#f3f5fa]">
    <section
      id="top"
      aria-labelledby="home-title"
      className="relative isolate overflow-hidden border-b border-white/10 bg-[radial-gradient(ellipse_at_78%_5%,rgba(233,196,106,0.15),transparent_36%),linear-gradient(135deg,#070c16_0%,#101a2d_58%,#0a1020_100%)]"
    >
      <div className="pointer-events-none absolute -end-28 top-16 h-80 w-80 rounded-full border border-foil/15" aria-hidden />
      <div className="pointer-events-none absolute -end-12 top-32 h-48 w-48 rounded-full border border-foil/10" aria-hidden />
      <div className="relative mx-auto grid max-w-[1240px] gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-14 lg:py-20">
        <div>
          <p className="micro inline-flex items-center gap-2 rounded-full border border-foil/35 bg-foil/[0.08] px-3.5 py-2 text-foil">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-foil" />
            {d.homePage.eyebrow}
          </p>
          <h1 id="home-title" className="mt-6 max-w-[16ch] text-[clamp(2.5rem,6.2vw,4.8rem)] font-black leading-[1.12] tracking-tight text-white">
            {d.homePage.headline}
          </h1>
          <p className="mt-5 max-w-[58ch] text-[15px] leading-8 text-slate-300 sm:text-base">
            {d.homePage.summary}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={href("/pools")}
              className="focus-ring inline-flex min-h-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#f3d88e] to-[#b98a43] px-6 py-3 text-sm font-extrabold text-[#17130b] shadow-[0_12px_30px_rgba(185,138,67,0.18)] transition hover:brightness-110"
            >
              {d.homePage.poolsCta}
            </Link>
            <Link
              href={href("/verify")}
              className="focus-ring inline-flex min-h-12 items-center justify-center rounded-xl border border-foil/40 bg-white/[0.025] px-5 py-3 text-sm font-bold text-foil transition hover:bg-foil/[0.08]"
            >
              {d.homePage.verifyCta}
            </Link>
          </div>
          {!demo || loading || dataUnavailable ? (
            <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-slate-300" role={dataUnavailable ? "alert" : undefined}>
              <span className={`h-2 w-2 rounded-full ${demo ? "bg-foil" : "bg-emerald-400"}`} />
              <span>{status}</span>
            </div>
          ) : null}
        </div>

        <article className="relative rounded-3xl border border-foil/25 bg-[linear-gradient(145deg,rgba(20,30,50,0.98),rgba(10,16,30,0.97))] p-5 shadow-[0_24px_70px_rgba(0,0,0,0.32)] sm:p-7">
          <div className="absolute inset-x-7 top-0 h-px bg-gradient-to-r from-transparent via-foil/70 to-transparent" aria-hidden />
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="micro text-foil">{d.homePage.currentPool}</p>
              <h2 className="mt-2 text-2xl font-black text-white sm:text-3xl">{tier?.name ?? d.ui.noData}</h2>
              {round ? (
                <p dir="ltr" className="mt-1 font-display text-xs text-slate-400">
                  {d.homePage.roundId} #{formatNumber(round.id, locale)}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {round ? <span className="rounded-full border border-emerald-300/25 bg-emerald-300/[0.08] px-3 py-1.5 text-[10px] font-bold text-emerald-200">{d.homePage.poolOpen}</span> : null}
            </div>
          </div>

          {round ? (
            <>
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <SummaryValue label={d.pool.price} value={round.priceUsd === null ? d.ui.noData : usd(round.priceUsd, locale)} emphasis />
                <SummaryValue label={d.pool.prize} value={usd(round.prize, locale)} emphasis />
                <SummaryValue label={d.homePage.maximumCapacity} value={n(capacity ?? 0)} />
                <SummaryValue label={d.pool.sold} value={n(sold ?? 0)} />
                <SummaryValue label={d.platformNav.remaining} value={n(remaining ?? 0)} />
              </div>
              {capacity !== null && sold !== null ? (
                <div className="mt-5">
                  <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-300">
                    <span>{d.phase2.tiers.liveProgress}</span>
                    <span dir="ltr" className="font-display tabular-nums text-foil">{n(sold)} / {n(capacity)}</span>
                  </div>
                  <div
                    className="h-2 overflow-hidden rounded-full bg-white/10"
                    role="progressbar"
                    aria-label={d.phase2.tiers.liveProgress}
                    aria-valuemin={0}
                    aria-valuemax={capacity}
                    aria-valuenow={sold}
                  >
                    <div className="h-full rounded-full bg-gradient-to-r from-[#9d783d] via-[#dfc174] to-[#f3d88e]" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="mt-5 rounded-xl border border-white/10 bg-black/15 p-4 text-sm leading-7 text-slate-300" role={dataUnavailable ? "alert" : "status"}>
              {dataUnavailable ? d.errors.unavailable : loading ? d.ui.statusLoading : d.homePage.noActivePool}
            </p>
          )}

          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-white/10 pt-4 text-xs">
            <Link href={href("/pools")} className="focus-ring rounded text-slate-300 underline-offset-4 hover:text-foil hover:underline">{d.homePage.poolsCta}</Link>
            <Link href={href("/verify")} className="focus-ring rounded text-slate-300 underline-offset-4 hover:text-foil hover:underline">{d.homePage.verifyCta}</Link>
          </div>
        </article>
      </div>
    </section>

    <PromoVideo />

    <section aria-labelledby="wheel-preview-title" className="mx-auto max-w-[1240px] px-4 py-12 sm:px-6 lg:py-16">
      <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
        <div>
          <p className="micro text-foil">{d.wheel.kicker}</p>
          <h2 id="wheel-preview-title" className="mt-3 text-3xl font-black leading-tight text-white sm:text-4xl">
            {d.wheel.title1} <span className="gold-text">{d.wheel.titleGold}</span>
          </h2>
          <p className="micro mt-4 text-slate-400">{d.homePage.wheelEligibility}</p>
          <p className="mt-4 text-sm leading-7 text-slate-300">{d.wheel.body}</p>
          <Link href={href("/wheel")} className="focus-ring mt-6 inline-flex min-h-11 items-center justify-center rounded-xl border border-foil/40 px-4 py-2.5 text-sm font-bold text-foil transition hover:bg-foil/[0.08]">
            {d.homePage.wheelRules} →
          </Link>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0d1423] p-5 sm:p-6">
          <p className="micro text-slate-400">{d.homePage.wheelRewards}</p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[d.wheel.tierBase, d.wheel.tierSilver, d.wheel.tierGold, d.wheel.tierPremium, d.wheel.tierJackpot].map((reward) => (
              <div key={reward} className="rounded-xl border border-foil/15 bg-foil/[0.045] px-3 py-3 text-center text-xs font-semibold leading-5 text-foil">
                {reward}
              </div>
            ))}
          </div>
          <div className="mt-5 grid gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
            <div>
              <p className="micro text-slate-400">{d.homePage.wheelReferral}</p>
              <p className="mt-2 text-xs leading-6 text-slate-300">{d.wheel.lockedBody}</p>
            </div>
            <div>
              <p className="micro text-slate-400">{d.homePage.wheelRestrictions}</p>
              <p className="mt-2 text-xs leading-6 text-slate-300">{d.wheel.oddsNote}</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section aria-labelledby="winner-preview-title" className="border-y border-white/10 bg-[linear-gradient(110deg,rgba(233,196,106,0.06),transparent_45%),#0a1020]">
      <div className="mx-auto max-w-[1240px] px-4 py-12 sm:px-6 lg:py-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="micro text-foil">{d.homePage.winnerKicker}</p>
            <h2 id="winner-preview-title" className="mt-2 text-2xl font-black text-white sm:text-3xl">{d.homePage.winnerTitle}</h2>
          </div>
          {winner && demo ? (
            <span className="rounded-full border border-foil/50 bg-foil/10 px-3 py-1.5 text-[11px] font-extrabold tracking-wide text-foil">
              {d.homePage.demoResult}
            </span>
          ) : null}
        </div>
        {winner ? (
          <article className="mt-6 grid gap-5 rounded-2xl border border-foil/20 bg-[#0e1728] p-5 sm:grid-cols-2 sm:p-6">
            <div className="grid grid-cols-2 gap-4">
              <SummaryValue label={d.spotlight.winner} value={winner.winnerAccount || winner.winnerName} />
              <SummaryValue label={d.spotlight.prize} value={usd(winner.prize, locale)} emphasis />
              <SummaryValue label={d.homePage.roundId} value={`#${formatNumber(winner.roundId, locale)}`} />
              <SummaryValue label={d.spotlight.serial} value={winner.winningSerial} />
              <SummaryValue
                label={d.homePage.settlementDate}
                value={formatLtrDate(winner.settledAt)}
              />
              <SummaryValue
                label={d.spotlight.settledAt}
                value={d.homePage.approvedSettled}
              />
            </div>
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-black/15 p-4">
              <p className="text-sm leading-7 text-slate-300">{d.homePage.proofAvailable}</p>
              <Link
                href={href(`/verify/${winner.roundId}`)}
                className="focus-ring inline-flex min-h-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#f3d88e] to-[#b98a43] px-5 py-3 text-sm font-extrabold text-[#17130b] transition hover:brightness-110"
              >
                {d.spotlight.verify} →
              </Link>
            </div>
          </article>
        ) : (
          <div
            data-winner-empty-state
            className="mt-6 flex flex-col gap-4 rounded-2xl border border-white/10 bg-[linear-gradient(120deg,rgba(233,196,106,0.07),rgba(13,20,35,0.96)_42%)] p-5 sm:flex-row sm:items-center sm:p-6"
            role={dataUnavailable ? "alert" : "status"}
          >
            <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-foil/35 bg-foil/[0.08] text-foil">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            </span>
            <p className="min-w-0 flex-1 text-sm leading-7 text-slate-300">
              {dataUnavailable ? d.errors.unavailable : d.homePage.winnerEmpty}
            </p>
            <Link
              href={href("/verify")}
              className="focus-ring inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-foil/40 px-4 py-2.5 text-sm font-bold text-foil transition hover:bg-foil/[0.08]"
            >
              {d.homePage.verifyCta} →
            </Link>
          </div>
        )}
      </div>
    </section>

    <section aria-labelledby="finance-title" className="mx-auto max-w-[1240px] px-4 py-12 sm:px-6 lg:py-16">
      <div className="max-w-3xl">
        <p className="micro text-foil">{d.homePage.allocationKicker}</p>
        <h2 id="finance-title" className="mt-3 text-3xl font-black text-white sm:text-4xl">{d.homePage.allocationTitle}</h2>
        <p className="mt-3 text-sm leading-7 text-slate-300">{d.homePage.allocationIntro}</p>
      </div>
      <div className="mt-7 grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-white/10 bg-[#0d1423] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-bold text-white">{d.homePage.currentPool}</h3>
            {demo ? <BalanceBadge kind="demo" /> : <BalanceBadge kind="ledger" />}
          </div>
          {round ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <SummaryValue label={d.homePage.grossAtCapacity} value={allocation?.pool ?? d.ui.noData} />
              <SummaryValue label={d.phase2.tiers.winner} value={usd(round.prize, locale)} />
              <SummaryValue
                label={d.phase2.tiers.vaultShare}
                value={round.treasuryContribution === null ? d.ui.noData : usd(round.treasuryContribution, locale)}
              />
              <SummaryValue
                label={d.phase2.tiers.siteShare}
                value={round.adminGrossRevenue === null ? d.ui.noData : usd(round.adminGrossRevenue, locale)}
              />
            </div>
          ) : (
            <p className="mt-4 text-sm leading-7 text-slate-300">{d.homePage.noActivePool}</p>
          )}
          <p className="mt-4 text-[11px] leading-6 text-slate-400">{d.homePage.allocationIntro}</p>
        </article>

        <article className="rounded-2xl border border-white/10 bg-[#0d1423] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="micro text-foil">{d.phase2.transparency.ledgerBalance}</p>
              <h3 className="mt-2 text-lg font-bold text-white">{d.phase2.transparency.vaultTitle}</h3>
            </div>
            <BalanceBadge kind={demo ? "demo" : "ledger"} />
          </div>
          <p dir="ltr" className="mt-4 font-display tabular-nums text-3xl font-black text-white">
            {ledgerAvailable ? usd(viewState.vault.balance, locale) : d.ui.noData}
          </p>
          <p className="mt-2 text-xs leading-6 text-slate-400">
            {ledgerAvailable ? d.phase2.transparency.ledgerVerified : d.homePage.ledgerUnavailable}
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <SummaryValue
              label={d.homePage.protectedCapital}
              value={ledgerAvailable ? usd(viewState.vault.initialCapital, locale) : d.ui.noData}
            />
            <SummaryValue
              label={d.homePage.paidPrizes}
              value={ledgerAvailable ? usd(viewState.vault.totalPaid, locale) : d.ui.noData}
            />
            <SummaryValue
              label={d.homePage.treasuryTransfers}
              value={ledgerAvailable ? usd(viewState.vault.treasuryPaid, locale) : d.ui.noData}
            />
            <SummaryValue
              label={d.homePage.settledRounds}
              value={ledgerAvailable ? n(viewState.vault.roundsCompleted) : d.ui.noData}
            />
          </div>
          <p className="mt-4 text-[11px] leading-6 text-slate-400">{d.homePage.ledgerNote}</p>
          <Link href={href("/treasury")} className="focus-ring mt-5 inline-flex min-h-10 items-center rounded-lg border border-foil/35 px-4 py-2 text-sm font-bold text-foil transition hover:bg-foil/[0.08]">
            {d.platformNav.treasury} →
          </Link>
        </article>
      </div>
    </section>

    <section aria-labelledby="impact-title" className="border-y border-foil/15 bg-[radial-gradient(ellipse_at_12%_50%,rgba(233,196,106,0.08),transparent_48%),#0a1020]">
      <div className="mx-auto grid max-w-[1240px] gap-5 px-4 py-10 sm:px-6 sm:py-12 md:grid-cols-[0.45fr_1fr] md:items-center">
        <p className="micro text-foil">{d.homePage.impactKicker}</p>
        <div>
          <h2 id="impact-title" className="text-2xl font-black text-white sm:text-3xl">{d.homePage.impactTitle}</h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-300">{d.homePage.impactBody}</p>
          <p className="mt-2 text-xs leading-6 text-slate-400">{d.homePage.impactDisclaimer}</p>
        </div>
      </div>
    </section>

    <section aria-labelledby="responsible-title" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:py-12">
      <div className="rounded-2xl border border-white/10 bg-[#0d1423] p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <span dir="ltr" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-foil/60 font-display text-sm font-extrabold text-foil">{d.homePage.ageBadge}</span>
          <div className="min-w-0 flex-1">
            <p className="micro text-foil">{d.homePage.ageRestriction}</p>
            <h2 id="responsible-title" className="mt-2 text-xl font-black text-white">{d.footer.responsible}</h2>
            <p className="mt-2 max-w-4xl text-sm leading-7 text-slate-300">{d.homePage.responsibleBody}</p>
          </div>
        </div>
        <nav aria-label={d.footer.legal} className="mt-5 flex flex-wrap gap-x-5 gap-y-3 border-t border-white/10 pt-4 text-xs">
          <Link href={href("/responsible-gaming")} className="focus-ring rounded text-foil underline-offset-4 hover:underline">{d.footer.responsible}</Link>
          <Link href={href("/terms")} className="focus-ring rounded text-slate-300 underline-offset-4 hover:text-foil hover:underline">{d.footer.terms}</Link>
          <Link href={href("/privacy")} className="focus-ring rounded text-slate-300 underline-offset-4 hover:text-foil hover:underline">{d.footer.privacy}</Link>
          <Link href={href("/help")} className="focus-ring rounded text-slate-300 underline-offset-4 hover:text-foil hover:underline">{d.platformNav.help}</Link>
        </nav>
      </div>
    </section>
    </div>
  );
}

function SummaryValue({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-black/15 p-3.5">
    <p className="micro text-slate-400">{label}</p>
    <p dir="auto" className={`mt-2 break-words font-display tabular-nums text-base font-bold ${emphasis ? "text-foil" : "text-white"}`}>{value}</p>
    </div>
  );
}
