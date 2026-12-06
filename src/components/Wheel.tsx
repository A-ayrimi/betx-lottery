"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useApp } from "./AppProvider";
import { formatCurrency, money } from "@/lib/format";
import { useI18n } from "@/i18n/client";
import { WHEEL_SECTORS, WHEEL_TOTAL_WEIGHT, wheelProbabilitiesByPrize } from "@/lib/wheel";
import type { WheelFairnessReceipt, WheelSpinCommitment } from "@/lib/wheelFairness";
import { burstFrom } from "@/lib/dollarFx";
import { walletReferralUrl } from "@/lib/wheelSpinRules";
import { createWheelSpinIdempotencyKey } from "@/lib/wheelFinance";
import { resolveWheelResultPresentation, type WheelResultPresentation } from "@/lib/wheelPresentation";

const GUEST_SPIN_KEY = "betx_guest_wheel_at";
const SPIN_COOLDOWN_MS = 24 * 60 * 60 * 1000;

type PendingStage = "commitment" | "spin" | null;
type ServerVerification = "checking" | "verified" | "failed" | "unavailable" | null;

export function Wheel() {
  const { state, spin, commitWheelSpin, setToast, refresh, loading, dataUnavailable, isPreview, isDemoSession, canonicalOrigin } = useApp();
  const { d, t, n, locale } = useI18n();
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [spinResult, setSpinResult] = useState<WheelResultPresentation | null>(null);
  const [pendingStage, setPendingStage] = useState<PendingStage>(null);
  const [fairness, setFairness] = useState<WheelFairnessReceipt | null>(null);
  const [serverVerification, setServerVerification] = useState<ServerVerification>(null);
  const [confetti, setConfetti] = useState<number[]>([]);
  const [guestCanSpin, setGuestCanSpin] = useState(true);
  const [copied, setCopied] = useState(false);
  const timers = useRef<number[]>([]);
  const wheelRef = useRef<HTMLDivElement>(null);
  const spinKeyRef = useRef<string | null>(null);

  const user = state?.user;
  const maintenance = !isPreview && Boolean(
    state?.config?.maintenanceMode ?? state?.config?.maintenance,
  );

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      activeTimers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    if (!fairness) return;
    let cancelled = false;
    void fetch("/api/wheel/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commitment: fairness.commitment,
        digest: fairness.digest,
        serverSeed: fairness.serverSeed,
        clientSeed: fairness.clientSeed,
        nonce: fairness.nonce,
        profitCents: fairness.profitCents,
        index: fairness.index,
        prizeCents: fairness.prizeCents,
      }),
    })
      .then((res) => res.json())
      .then((json) => {
      if (!cancelled) setServerVerification(json.ok && json.valid ? "verified" : "failed");
      })
      .catch(() => {
      if (!cancelled) setServerVerification("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [fairness]);

  useEffect(() => {
    if (isPreview) {
      const id = window.setTimeout(() => setGuestCanSpin(true), 0);
      return () => window.clearTimeout(id);
    }
    const timer = window.setTimeout(() => {
      const last = Number(localStorage.getItem(GUEST_SPIN_KEY) || 0);
      setGuestCanSpin(!last || Date.now() - last >= SPIN_COOLDOWN_MS);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isPreview]);

  const walletUser = Boolean(user?.walletAddress);
  const welcomeSpinUsed = Boolean(user?.welcomeSpinUsed);
  const referralSpinUnlocks = Math.max(0, user?.referralSpinUnlocks ?? user?.bonusSpins ?? 0);
  const remainingSpins = walletUser
    ? (welcomeSpinUsed ? 0 : 1) + referralSpinUnlocks
    : 0;
  const canSpin = isPreview || (user ? (walletUser ? remainingSpins > 0 : guestCanSpin) : guestCanSpin);
  const locked = Boolean(user && walletUser && !isPreview && remainingSpins <= 0);

  const referralUrl = useMemo(() => {
    const code = user?.referralCode?.trim();
    if (!code) return "";
    // canonical site origin supplied by the server via AppProvider (APP_URL);
    // browser origin is only a local-development fallback. Never read config.appUrl on the client.
    const browserOrigin = typeof window === "undefined" ? "" : window.location.origin;
    const origin = canonicalOrigin || browserOrigin;
    return walletReferralUrl(code, origin, state?.config?.botUsername ?? null, canonicalOrigin);
  }, [canonicalOrigin, state?.config?.botUsername, user?.referralCode]);

  const copyReferralUrl = async () => {
    if (!referralUrl) return;
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopied(true);
      const timer = window.setTimeout(() => setCopied(false), 1800);
      timers.current.push(timer);
    } catch {
      setToast(referralUrl);
    }
  };

  const sectors = WHEEL_SECTORS;
  const probabilities = wheelProbabilitiesByPrize();
  const prizeCards = (() => {
    const labels = [
      d.wheel.tierBase,
      d.wheel.tierSilver,
      d.wheel.tierGold,
      d.wheel.tierPremium,
      d.wheel.tierJackpot,
    ];
    return Array.from(new Set(sectors.map((s) => s.value)))
      .sort((a, b) => a - b)
      .map((value, i) => ({
        value: formatCurrency(value, locale),
        label: labels[i] ?? formatCurrency(value, locale),
      }));
  })();

  const slices = useMemo(
    () =>
      sectors.map((s, i) => {
        const a0 = (i * 360) / sectors.length;
        const a1 = ((i + 1) * 360) / sectors.length;
        return { ...s, a0, a1, mid: (a0 + a1) / 2 };
      }),
    [sectors],
  );


  const calcNextRotation = (sectorIndex: number) => {
    const sliceAngle = 360 / sectors.length;
    const step =
      (360 - ((rotation + sectorIndex * sliceAngle + sliceAngle / 2) % 360)) %
      360;
    return rotation + 360 * 5 + step;
  };

  const doSpin = async () => {
    if (spinning) return;

    if (isPreview) {
      setSpinning(true);
      setSpinResult(null);
      setFairness(null);
      setServerVerification(null);
      setPendingStage(null);
      const idx = Math.floor(Math.random() * sectors.length);
      setRotation(calcNextRotation(idx));
      const timer = window.setTimeout(() => {
        setSpinning(false);
        setToast(
          t(d.wheel.guestPractice, {
            amount: formatCurrency(sectors[idx]?.value ?? 0, locale),
          }),
        );
        setConfetti(Array.from({ length: 18 }, (_, k) => k));
        const clear = window.setTimeout(() => setConfetti([]), 2600);
        timers.current.push(clear);
      }, 4300);
      timers.current.push(timer);
      return;
    }

    if (maintenance || loading || dataUnavailable) {
      setToast(d.errors.unavailable);
      return;
    }

    if (!user) {
      const last = Number(localStorage.getItem(GUEST_SPIN_KEY) || 0);
      if (last && Date.now() - last < SPIN_COOLDOWN_MS) {
        setGuestCanSpin(false);
        setToast(d.wheel.spinUnavailable);
        return;
      }
      localStorage.setItem(GUEST_SPIN_KEY, String(Date.now()));
      setGuestCanSpin(false);
      setSpinning(true);
      setSpinResult(null);
      setFairness(null);
      setServerVerification(null);
      setPendingStage(null);

      const idx = Math.floor(Math.random() * sectors.length);
      setRotation(calcNextRotation(idx));

      const timer = window.setTimeout(() => {
        setSpinning(false);
        setToast(
          t(d.wheel.guestPractice, {
            amount: formatCurrency(sectors[idx]?.value ?? 0, locale),
          }),
        );
      }, 4300);
      timers.current.push(timer);
      return;
    }

    if (!canSpin) {
      setToast(walletUser ? d.errors.spinLocked : d.wheel.spinUnavailable);
      return;
    }

    setSpinning(true);
    setSpinResult(null);
    setPendingStage(isDemoSession ? null : "commitment");
    setFairness(null);
    setServerVerification(null);

    let commitment: WheelSpinCommitment | null = null;
    if (!isDemoSession) {
      commitment = await commitWheelSpin();
      if (!commitment) {
        setPendingStage(null);
        setSpinning(false);
        return;
      }
    }
    if (!isDemoSession) setPendingStage("spin");
    const clientSeed = globalThis.crypto?.randomUUID?.() ?? createWheelSpinIdempotencyKey();
    if (!spinKeyRef.current) spinKeyRef.current = createWheelSpinIdempotencyKey();
    const res = await spin(
      spinKeyRef.current,
      commitment
        ? { commitmentId: commitment.commitmentId, clientSeed }
        : { commitmentId: 0, clientSeed },
    );
    if (!res.ok) {
      setPendingStage(null);
      setSpinning(false);
      return;
    }
    if (
      res.index === undefined ||
      !Number.isSafeInteger(res.index) ||
      res.index < 0 ||
      res.index >= sectors.length
    ) {
      setPendingStage(null);
      setSpinning(false);
      setToast(d.toast.spinFail);
      return;
    }
    if (res.prize === undefined || res.loyaltySpins === undefined) {
      setPendingStage(null);
      setSpinning(false);
      setToast(d.toast.spinFail);
      return;
    }
    const resultPresentation = resolveWheelResultPresentation({
      cashAmount: res.prize,
      bonusSpins: res.loyaltySpins,
      adjustedForProfit: Boolean(res.fairness?.adjustedForProfit),
    });
    if (!resultPresentation) {
      setPendingStage(null);
      setSpinning(false);
      setToast(d.toast.spinFail);
      return;
    }
    spinKeyRef.current = null;
    setPendingStage(null);
    void refresh();
    setFairness(res.fairness ?? null);
    setServerVerification(res.fairness ? "checking" : null);

    setRotation(calcNextRotation(res.index));

    const t1 = window.setTimeout(() => {
      setSpinning(false);
      setSpinResult(resultPresentation);
      const won = resultPresentation.cashAmount;
      if (won > 0) {
        burstFrom(wheelRef.current, {
          count: won >= 1 ? 24 : 12,
          power: won >= 1 ? 1.3 : 0.85,
        });
        setConfetti(Array.from({ length: 26 }, (_, k) => k));
        const t2 = window.setTimeout(() => setConfetti([]), 2600);
        timers.current.push(t2);
      }
      void refresh();
    }, 4300);

    timers.current.push(t1);
  };

  const isDisabled = spinning || (!isPreview && (loading || dataUnavailable || maintenance));
  const pendingMessage =
    pendingStage === "commitment"
      ? d.wheel.pendingCommitment
      : pendingStage === "spin"
        ? d.wheel.pendingResult
        : null;

  return (
    <section id="wheel" className="relative overflow-hidden py-20 lg:py-28">
      <div className="guilloche pointer-events-none absolute inset-0 opacity-50" />
      <div className="relative mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-14 px-4 sm:px-6 lg:grid-cols-[0.95fr_1.05fr]">
        {/* wheel */}
        <div ref={wheelRef} className="relative mx-auto aspect-square w-full max-w-[460px]">
          <div aria-hidden className="wheel-ambient-noir pointer-events-none absolute -inset-[13%] rounded-full" />
          {confetti.map((k) => (
            <span
              key={k}
              className="confetti"
              style={{
                left: `${(k * 3.9 + 4) % 100}%`,
                background:
                  k % 3 === 0 ? "#E9C46A" : k % 3 === 1 ? "#35FFB0" : "#F6E3AE",
                animationDuration: `${1.8 + (k % 5) * 0.32}s`,
                animationDelay: `${(k % 7) * 0.08}s`,
              }}
            />
          ))}

          {/* ── rotating dial — guilloché noir ─────────────────────────── */}
          <button
            type="button"
            onClick={() => void doSpin()}
            disabled={isDisabled}
            aria-label={pendingMessage ?? d.wheel.spin}
            aria-disabled={!canSpin}
            aria-busy={Boolean(pendingMessage || spinning)}
            className="absolute inset-0 rounded-full border-0 bg-transparent p-0 disabled:cursor-not-allowed"
            style={{
              transition: spinning
                ? "transform 4200ms cubic-bezier(0.12,0.72,0.06,1)"
                : "none",
              transform: `rotate(${rotation}deg)`,
            }}
          >
            <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden>
              <defs>
                <radialGradient id="noir-dial" cx="50%" cy="34%" r="80%">
                  <stop offset="0" stopColor="#1a1611" />
                  <stop offset="0.55" stopColor="#100d0a" />
                  <stop offset="1" stopColor="#060504" />
                </radialGradient>
                <radialGradient id="noir-segA" gradientUnits="userSpaceOnUse" cx="100" cy="64" r="92">
                  <stop offset="0" stopColor="#151209" />
                  <stop offset="0.5" stopColor="#0e0b08" />
                  <stop offset="1" stopColor="#080605" />
                </radialGradient>
                <radialGradient id="noir-segB" gradientUnits="userSpaceOnUse" cx="100" cy="64" r="92">
                  <stop offset="0" stopColor="#110e0b" />
                  <stop offset="0.5" stopColor="#0c0a08" />
                  <stop offset="1" stopColor="#060504" />
                </radialGradient>
                <radialGradient id="noir-segGold" gradientUnits="userSpaceOnUse" cx="100" cy="64" r="92">
                  <stop offset="0" stopColor="#e9cd8a" />
                  <stop offset="0.45" stopColor="#c8a354" />
                  <stop offset="0.78" stopColor="#8f7038" />
                  <stop offset="1" stopColor="#40300f" />
                </radialGradient>
                <radialGradient id="noir-edge" cx="50%" cy="50%" r="50%">
                  <stop offset="0" stopColor="#000000" stopOpacity="0" />
                  <stop offset="0.78" stopColor="#000000" stopOpacity="0" />
                  <stop offset="0.93" stopColor="#000000" stopOpacity="0.34" />
                  <stop offset="1" stopColor="#000000" stopOpacity="0.62" />
                </radialGradient>
                <radialGradient id="noir-hob" cx="50%" cy="42%" r="62%">
                  <stop offset="0" stopColor="#201d17" />
                  <stop offset="0.55" stopColor="#12100d" />
                  <stop offset="1" stopColor="#080706" />
                </radialGradient>
                <pattern id="noir-grain" width="4.3" height="4.3" patternUnits="userSpaceOnUse">
                  <circle cx="2.15" cy="2.15" r="1.52" fill="url(#noir-hob)" />
                </pattern>
                <linearGradient id="noir-gold-hairline" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#8f7038" />
                  <stop offset="0.5" stopColor="#f4e3b2" />
                  <stop offset="1" stopColor="#6e5220" />
                </linearGradient>
              </defs>

              {/* dial base */}
              <circle cx="100" cy="100" r="84.8" fill="url(#noir-dial)" />

              {/* onyx / champagne wedges */}
              {slices.map((s, i) => {
                const r = 84.8;
                const cx = 100;
                const cy = 100;
                const labelR = 52.5;
                const svgNumber = (value: number) => Number(value.toFixed(3));
                const p = (deg: number) => [
                  svgNumber(cx + r * Math.sin((deg * Math.PI) / 180)),
                  svgNumber(cy - r * Math.cos((deg * Math.PI) / 180)),
                ];
                const [x0, y0] = p(s.a0);
                const [x1, y1] = p(s.a1);
                const lx = svgNumber(cx + labelR * Math.sin((s.mid * Math.PI) / 180));
                const ly = svgNumber(cy - labelR * Math.cos((s.mid * Math.PI) / 180));
                const uprightRotation = svgNumber(-(rotation % 360));
                const big = s.a1 - s.a0 > 180 ? 1 : 0;
                const gold = s.value >= 1;
                const ink = gold ? "#241a06" : "#ece7da";
                return (
                  <g key={i}>
                    <path
                      d={`M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${big} 1 ${x1},${y1} Z`}
                      fill={gold ? "url(#noir-segGold)" : i % 2 === 0 ? "url(#noir-segA)" : "url(#noir-segB)"}
                    />
                    <g transform={`rotate(${uprightRotation} ${lx} ${ly})`}>
                      <text
                        x={lx}
                        y={locale === "fa" ? ly - 4 : ly}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        direction="ltr"
                        unicodeBidi="embed"
                        fontSize={locale === "fa" ? 9.6 : 10.4}
                        letterSpacing="0.02em"
                        fontWeight="700"
                        fill={ink}
                        stroke={gold ? "rgba(70,48,10,0.4)" : "rgba(0,0,0,0.65)"}
                        strokeWidth="2.1"
                        strokeLinejoin="round"
                        style={{ paintOrder: "stroke" }}
                        fontFamily="var(--font-display), ui-sans-serif, system-ui, sans-serif"
                      >
                        <tspan direction="ltr" style={{ unicodeBidi: "isolate" }}>
                          ${money(s.value)}
                        </tspan>
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* clous de paris engine-turning over the dial */}
              <circle cx="100" cy="100" r="84.8" fill="url(#noir-grain)" opacity="0.5" />

              {/* sunray brushing */}
              {Array.from({ length: 60 }, (_, k) => {
                const a = (k * 6 * Math.PI) / 180;
                const x1 = 100 + 12 * Math.sin(a);
                const y1 = 100 - 12 * Math.cos(a);
                const x2 = 100 + 84.4 * Math.sin(a);
                const y2 = 100 - 84.4 * Math.cos(a);
                return <line key={k} x1={x1.toFixed(2)} y1={y1.toFixed(2)} x2={x2.toFixed(2)} y2={y2.toFixed(2)} stroke="#ffffff" strokeOpacity={k % 2 ? 0.014 : 0.032} strokeWidth="0.55" />;
              })}

              {/* engraved separators: groove + gold hairline */}
              {sectors.map((_, i) => {
                const a = (i * 360) / sectors.length;
                const rad = (a * Math.PI) / 180;
                const sx = 100 + 25.5 * Math.sin(rad);
                const sy = 100 - 25.5 * Math.cos(rad);
                const ex = 100 + 84.8 * Math.sin(rad);
                const ey = 100 - 84.8 * Math.cos(rad);
                return (
                  <g key={`sep-${i}`}>
                    <line x1={sx.toFixed(2)} y1={sy.toFixed(2)} x2={ex.toFixed(2)} y2={ey.toFixed(2)} stroke="#000000" strokeOpacity="0.8" strokeWidth="1.5" />
                    <line x1={sx.toFixed(2)} y1={sy.toFixed(2)} x2={ex.toFixed(2)} y2={ey.toFixed(2)} stroke="#d4b36a" strokeOpacity="0.34" strokeWidth="0.5" />
                  </g>
                );
              })}

              {/* printed chapter track + hairlines */}
              <circle cx="100" cy="100" r="64.5" fill="none" stroke="#ece7da" strokeOpacity="0.16" strokeWidth="2.9" strokeDasharray="0.65 6.24" />
              <circle cx="100" cy="100" r="44" fill="none" stroke="#d4b36a" strokeOpacity="0.3" strokeWidth="0.8" />

              {/* dial edge vignette */}
              <circle cx="100" cy="100" r="84.8" fill="url(#noir-edge)" />
            </svg>
          </button>

          {/* ── static black-PVD bezel: brushed steel, indices, screws, chamfers ── */}
          <svg viewBox="0 0 200 200" className="noir-case-shadow pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            <defs>
              <radialGradient id="noir-case" cx="50%" cy="36%" r="76%">
                <stop offset="0" stopColor="#26221c" />
                <stop offset="0.55" stopColor="#14110e" />
                <stop offset="0.82" stopColor="#0c0a08" />
                <stop offset="1" stopColor="#050403" />
              </radialGradient>
              <linearGradient id="noir-bezel" x1="18%" y1="7%" x2="82%" y2="96%">
                <stop offset="0" stopColor="#4a443a" />
                <stop offset="0.18" stopColor="#221f19" />
                <stop offset="0.36" stopColor="#0f0d0a" />
                <stop offset="0.52" stopColor="#080706" />
                <stop offset="0.68" stopColor="#1d1a15" />
                <stop offset="0.84" stopColor="#3a342b" />
                <stop offset="1" stopColor="#14110e" />
              </linearGradient>
              <pattern id="noir-brush" width="3.1" height="3.1" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
                <line x1="0" y1="0" x2="0" y2="3.1" stroke="#ffffff" strokeOpacity="0.05" strokeWidth="0.75" />
                <line x1="1.55" y1="0" x2="1.55" y2="3.1" stroke="#000000" strokeOpacity="0.26" strokeWidth="0.65" />
              </pattern>
              <linearGradient id="noir-gold" x1="0" y1="0" x2="0.4" y2="1">
                <stop offset="0" stopColor="#f4e3b2" />
                <stop offset="0.38" stopColor="#cbb26a" />
                <stop offset="0.75" stopColor="#8f7038" />
                <stop offset="1" stopColor="#57451f" />
              </linearGradient>
              <radialGradient id="noir-screw" cx="42%" cy="36%" r="64%">
                <stop offset="0" stopColor="#efe0b4" />
                <stop offset="0.6" stopColor="#a8873f" />
                <stop offset="1" stopColor="#33270c" />
              </radialGradient>
              <linearGradient id="noir-chamfer" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#8f7038" />
                <stop offset="0.5" stopColor="#f4e3b2" />
                <stop offset="1" stopColor="#6e5220" />
              </linearGradient>
            </defs>

            {/* case housing — annulus only, so the dial below stays visible */}
            <path fillRule="evenodd" fill="url(#noir-case)" stroke="#221e18" strokeWidth="1.1"
              d="M100,1.4 A98.6,98.6 0 1,0 99.9,1.4 Z M100,15.7 A84.3,84.3 0 1,1 100.1,15.7 Z" />

            {/* brushed PVD annulus */}
            <path fillRule="evenodd" fill="url(#noir-bezel)" d="M100,1.6 A98.4,98.4 0 1,0 99.9,1.6 Z M100,14.6 A85.4,85.4 0 1,1 100.1,14.6 Z" />
            <path fillRule="evenodd" fill="url(#noir-brush)" opacity="0.55" d="M100,1.6 A98.4,98.4 0 1,0 99.9,1.6 Z M100,14.6 A85.4,85.4 0 1,1 100.1,14.6 Z" />

            {/* black chapter ring with minor ticks */}
            <circle cx="100" cy="100" r="91.5" fill="none" stroke="#000000" strokeOpacity="0.55" strokeWidth="7.4" />
            {Array.from({ length: 60 }, (_, k) => {
              if (k % 5 === 0) return null;
              return (
                <g key={k} transform={`rotate(${k * 6} 100 100)`}>
                  <line x1="100" y1="7.6" x2="100" y2="12.6" stroke="#57503f" strokeWidth="0.85" />
                </g>
              );
            })}

            {/* applied gold baton indices (12) */}
            {Array.from({ length: 12 }, (_, k) => {
              const a = k * 30;
              return (
                <g key={k} transform={`rotate(${a} 100 100)`}>
                  <rect x="97.7" y="4.7" width="4.6" height="8.7" rx="1.15" fill="url(#noir-gold)" stroke="#050403" strokeWidth="0.7" />
                  <line x1="98.8" y1="5.8" x2="98.8" y2="12.2" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="0.6" />
                </g>
              );
            })}

            {/* 4 polished case screws on the diagonals */}
            {[45, 135, 225, 315].map((a) => (
              <g key={a} transform={`rotate(${a} 100 100)`}>
                <circle cx="100" cy="9.1" r="1.62" fill="url(#noir-screw)" stroke="#050403" strokeWidth="0.5" />
                <line x1="99" y1="9.1" x2="101" y2="9.1" stroke="#0a0806" strokeWidth="0.55" transform={`rotate(${a * 1.7} 100 9.1)`} />
              </g>
            ))}

            {/* inner chamfer — thin gold inlay + black groove */}
            <circle cx="100" cy="100" r="85.5" fill="none" stroke="url(#noir-chamfer)" strokeWidth="1.15" />
            <circle cx="100" cy="100" r="84.3" fill="none" stroke="#000000" strokeWidth="1.25" strokeOpacity="0.88" />

            {/* coin-edge hub ring (static, under the dome button) */}
            <circle cx="100" cy="100" r="24.6" fill="none" stroke="#000000" strokeWidth="3.1" strokeDasharray="1.45 2.05" strokeOpacity="0.9" />
            <circle cx="100" cy="100" r="22.7" fill="none" stroke="url(#noir-chamfer)" strokeWidth="1.2" strokeOpacity="0.9" />
          </svg>

          {/* ── pointer — Breguet moon gold hand ─────────────────────────── */}
          <div className="pointer-shadow absolute left-1/2 top-[-11px] z-20 -translate-x-1/2" aria-hidden>
            <svg width="44" height="58" viewBox="0 0 44 58">
              <defs>
                <linearGradient id="noir-hand" x1="0" y1="0" x2="0.35" y2="1">
                  <stop offset="0" stopColor="#f4e3b2" />
                  <stop offset="0.35" stopColor="#cbb26a" />
                  <stop offset="0.72" stopColor="#8f7038" />
                  <stop offset="1" stopColor="#57451f" />
                </linearGradient>
                <radialGradient id="noir-boss" cx="42%" cy="35%" r="68%">
                  <stop offset="0" stopColor="#fff8d8" />
                  <stop offset="0.55" stopColor="#cbb26a" />
                  <stop offset="1" stopColor="#4a3a17" />
                </radialGradient>
              </defs>
              <path d="M22 2.5 C 26.4 10.5 27.3 21 25.4 32.6 L 22 39.5 L 18.6 32.6 C 16.7 21 17.6 10.5 22 2.5 Z" fill="url(#noir-hand)" stroke="#050403" strokeWidth="1.15" strokeLinejoin="round" />
              <circle cx="22" cy="12.6" r="5.1" fill="#0a0806" stroke="url(#noir-hand)" strokeWidth="2.15" />
              <path d="M22 39.5 L 22 47.5" stroke="url(#noir-hand)" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="22" cy="49.5" r="2.9" fill="url(#noir-boss)" stroke="#050403" strokeWidth="0.9" />
            </svg>
          </div>

          {/* ── hub dome button ─────────────────────────────────────────── */}
          <button
            type="button"
            onClick={() => void doSpin()}
            disabled={isDisabled}
            aria-label={pendingMessage ?? d.wheel.spin}
            aria-disabled={!canSpin}
            aria-busy={Boolean(pendingMessage || spinning)}
            className={`btn-hub focus-ring absolute left-1/2 top-1/2 z-10 flex h-[22.6%] w-[22.6%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-center text-[clamp(0.68rem,1.5vw+0.3rem,1.05rem)] font-black leading-tight disabled:opacity-70 ${
              !canSpin ? "cursor-not-allowed opacity-70" : ""
            }`}
          >
            {spinning ? "..." : canSpin ? d.wheel.spin : d.wheel.tomorrow}
          </button>
        </div>

        {/* copy */}
        <div>
          <p className="micro text-neon-2">
            {isPreview ? `${d.wheel.kicker} · ${d.wc.demoBadge}` : d.wheel.kicker}
          </p>
          <h2 className="mt-4 text-[clamp(2.1rem,5.2vw,3.7rem)] font-black leading-[1.1] text-white">
            {d.wheel.title1}
            <br />
            <span className="gold-text">{d.wheel.titleGold}</span>
          </h2>
          <p className="mt-5 max-w-[56ch] text-[16px] leading-9 text-mint">
            {d.wheel.body}
          </p>
          {isPreview || isDemoSession || !user ? (
            <p className="mt-3 rounded-xl border border-foil/25 bg-foil/[0.06] px-4 py-3 text-[12px] leading-6 text-foil">
              {d.wheel.guestNote}
            </p>
          ) : null}

          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {prizeCards.map((c) => (
              <div key={c.value} className="panel rounded-2xl px-4 py-4 text-center">
                <p
                  dir="ltr"
                  className="font-display tnum text-xl font-bold text-foil"
                >
                  {c.value}
                </p>
                <p className="mt-1 text-[11px] text-mint">{c.label}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-neon-2/30 bg-neon-2/[0.05] px-4 py-4">
            <p className="micro text-neon-2">{d.wheel.oddsKicker}</p>
            <h3 className="mt-2 text-lg font-bold text-white">{d.wheel.oddsTitle}</h3>
            <p className="mt-2 text-[12px] leading-7 text-mint">{d.wheel.oddsBody}</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {probabilities.map((p) => (
                <li
                  key={p.valueCents}
                  className="flex items-center justify-between gap-3 rounded-xl border border-rule bg-black/20 px-3 py-2 text-[12px] text-mint"
                >
                  <span dir="ltr" className="font-display font-bold text-foil">
                    {formatCurrency(p.value, locale)}
                  </span>
                  <span dir="ltr" className="tnum text-white">
                    {p.weight}/{WHEEL_TOTAL_WEIGHT} · {p.percent.toFixed(2)}%
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[10px] leading-6 text-mint/80">{d.wheel.oddsNote}</p>
          </div>

          <div className="mt-6 rounded-2xl border border-foil/25 bg-foil/[0.05] px-4 py-3">
            <p className="micro text-foil">{d.phase2.wheel.consolationKicker}</p>
            <p className="mt-2 text-[12px] leading-7 text-mint">{d.phase2.wheel.consolationBody}</p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => void doSpin()}
              disabled={isDisabled}
              aria-disabled={!canSpin}
              aria-busy={Boolean(pendingMessage || spinning)}
              className={`btn-neon focus-ring rounded-2xl px-8 py-4 text-base font-bold disabled:opacity-55 ${
                !canSpin ? "cursor-not-allowed opacity-55" : ""
              }`}
            >
              {pendingMessage ??
                (spinning ? d.wheel.spinning : canSpin ? d.wheel.spinBtn : d.wheel.spinUnavailable)}
            </button>
            {user ? (
              <p className="text-sm text-mint">
                {d.wheel.yourBalance}{" "}
                <span dir="ltr" className="font-display tnum text-white">
                  {formatCurrency(user.balance, locale)}
                </span>
                {referralSpinUnlocks > 0 ? (
                  <span className="ms-2 rounded-full border border-foil/40 bg-foil/10 px-2.5 py-1 text-[11px] text-foil">
                    {t(d.wheel.bonus, { n: n(referralSpinUnlocks) })}
                  </span>
                ) : null}
              </p>
            ) : (
              <p className="text-sm text-mint">{d.wheel.loginHint}</p>
            )}
          </div>
          {pendingMessage ? (
            <p role="status" aria-live="polite" className="mt-3 text-sm leading-7 text-foil">
              {pendingMessage}
            </p>
          ) : null}

          {locked ? (
            <div className="mt-5 rounded-2xl border border-foil/30 bg-foil/[0.06] px-5 py-4">
              <p className="font-bold text-foil">{d.wheel.lockedTitle}</p>
              <p className="mt-2 text-[13px] leading-7 text-mint">{d.wheel.lockedBody}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-[12px] text-mint">
                <span className="rounded-full border border-rule px-2.5 py-1">
                  {d.wheel.statusWelcomeUsed}
                </span>
                <span className="rounded-full border border-rule px-2.5 py-1">
                  {referralSpinUnlocks > 0
                    ? t(d.wheel.statusReferralReady, { n: n(referralSpinUnlocks) })
                    : d.wheel.statusWaitingPurchase}
                </span>
              </div>
              {referralUrl ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <p className="micro text-neon-2">{d.wheel.referralLink}</p>
                  <input
                    readOnly
                    dir="ltr"
                    aria-label={d.wheel.referralLink}
                    value={referralUrl}
                    className="min-w-0 flex-1 rounded-lg border border-rule bg-black/25 px-3 py-2 font-display text-[11px] text-white"
                  />
                  <button
                    type="button"
                    onClick={() => void copyReferralUrl()}
                    className="btn-neon focus-ring rounded-lg px-4 py-2 text-[12px] font-bold"
                  >
                    {copied ? d.wheel.copied : d.wheel.copyLink}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {state ? (
            <motion.p
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              className="mt-7 rounded-2xl border border-rule bg-white/[0.03] px-5 py-4 text-[13px] leading-8 text-mint"
            >
              <span className="text-neon-2">◆</span>{" "}
              {t(d.wheel.floor, {
                amount: formatCurrency(state.vault.initialCapital, locale),
              })}
            </motion.p>
          ) : null}

          {spinResult ? (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              role="status"
              aria-live="polite"
              className="mt-6 rounded-2xl border border-foil/40 bg-foil/[0.1] px-6 py-5"
            >
              {spinResult.kind === "cash" ? (
                <div className="flex items-center gap-4">
                  <span dir="ltr" className="gold-text font-display tnum text-4xl font-bold">
                    +{formatCurrency(spinResult.cashAmount, locale)}
                  </span>
                  <p className="text-sm leading-7 text-mint">
                    {isDemoSession ? d.wheel.demoCashCredited : d.wheel.cashCredited}
                  </p>
                </div>
              ) : null}
              {spinResult.kind === "bonus-spin" ? (
                <p className="text-sm leading-7 text-mint">
                  {t(
                    isDemoSession ? d.wheel.demoBonusSpinRecorded : d.wheel.bonusSpinRecorded,
                    { n: n(spinResult.bonusSpins) },
                  )}{" "}
                  {d.wheel.noCashCredited}
                </p>
              ) : null}
              {spinResult.kind === "zero" ? (
                <p className="text-sm leading-7 text-mint">{d.wheel.noCashAwarded}</p>
              ) : null}
              {spinResult.kind === "cash" && spinResult.bonusSpins > 0 ? (
                <p className="mt-2 text-sm leading-7 text-mint">
                  {t(
                    isDemoSession ? d.wheel.demoBonusSpinRecorded : d.wheel.bonusSpinRecorded,
                    { n: n(spinResult.bonusSpins) },
                  )}
                </p>
              ) : null}
              {spinResult.adjustedForProfit ? (
                <p className="mt-2 text-sm leading-7 text-foil">{d.wheel.adjustedOutcome}</p>
              ) : null}
            </motion.div>
          ) : null}

          {fairness ? (
            <div className="mt-5 rounded-2xl border border-neon-2/30 bg-neon-2/[0.05] px-5 py-4">
              <p className="micro text-neon-2">{d.wheel.fairKicker}</p>
              <p className="mt-2 text-[12px] leading-7 text-mint">{d.wheel.fairBody}</p>
              <dl className="mt-3 grid gap-2 text-[11px] text-mint">
                <div className="flex justify-between gap-3">
                  <dt>{d.wheel.fairCommit}</dt>
                  <dd dir="ltr" className="break-all font-display text-white">{fairness.commitment}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>{d.wheel.fairDigest}</dt>
                  <dd dir="ltr" className="break-all font-display text-white">{fairness.digest}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>{d.wheel.fairReveal}</dt>
                  <dd dir="ltr" className="break-all font-display text-white">{fairness.serverSeed}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>{d.wheel.fairClient}</dt>
                  <dd dir="ltr" className="break-all font-display text-white">{fairness.clientSeed}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>{d.wheel.fairNonce}</dt>
                  <dd dir="ltr" className="break-all font-display text-white">{fairness.nonce}</dd>
                </div>
              </dl>
              <p
                role="status"
                aria-live="polite"
                className={`mt-3 text-[11px] font-bold ${
                  serverVerification === "failed" || !fairness.verified
                    ? "text-red-300"
                    : serverVerification === "verified"
                      ? "text-neon-2"
                      : "text-mint"
                }`}
              >
                {serverVerification === "failed" || !fairness.verified
                  ? d.wheel.fairMismatch
                  : serverVerification === "verified"
                    ? d.wheel.fairVerified
                    : serverVerification === "unavailable"
                      ? d.wheel.fairUnavailable
                      : d.wheel.fairChecking}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}