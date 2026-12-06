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

  const SYMBOL_BY_CENTS: Record<number, { glyph: string; glow: string }> = {
    5: { glyph: "✦", glow: "#ffd76a" },
    10: { glyph: "♣", glow: "#35ffb0" },
    25: { glyph: "◆", glow: "#ffd76a" },
    50: { glyph: "★", glow: "#35ffb0" },
    100: { glyph: "♛", glow: "#ffd76a" },
  };
  const symbolFor = (v: number) => SYMBOL_BY_CENTS[Math.round(v * 100)] ?? { glyph: "✦", glow: "#ffd76a" };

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
    <section id="wheel" className="relative overflow-hidden py-8 lg:py-10">
      <div className="guilloche pointer-events-none absolute inset-0 opacity-50" />
      <div className="relative mx-auto grid max-w-[1240px] grid-cols-1 items-start gap-14 px-4 sm:px-6 lg:grid-cols-[0.95fr_1.05fr]">
        {/* wheel */}
        <div ref={wheelRef} className="relative mx-auto aspect-square w-full max-w-[560px] self-start lg:sticky lg:top-36">
          <div aria-hidden className="wheel-ambient-emerald pointer-events-none absolute -inset-[13%] rounded-full" />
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

          {/* ── rotating baroque face — emerald & gold, BETX medallion ── */}
          <button
            type="button"
            onClick={() => void doSpin()}
            disabled={isDisabled}
            aria-label={pendingMessage ?? d.wheel.spin}
            aria-disabled={!canSpin}
            aria-busy={Boolean(pendingMessage || spinning)}
            className={`baroque-case-shadow absolute inset-0 rounded-full border-0 bg-transparent p-0 disabled:cursor-not-allowed ${
              !canSpin ? "opacity-70" : ""
            }`}
            style={{
              transition: spinning
                ? "transform 4200ms cubic-bezier(0.12,0.72,0.06,1)"
                : "none",
              transform: `rotate(${rotation}deg)`,
              clipPath: "circle(50% at 50% 50%)",
            }}
          >
            <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden>
              <defs>
                <radialGradient id="baroque-case" cx="50%" cy="34%" r="78%">
                  <stop offset="0" stopColor="#123a24" />
                  <stop offset="0.55" stopColor="#0a2416" />
                  <stop offset="1" stopColor="#030d08" />
                </radialGradient>
                <radialGradient id="baroque-face" cx="50%" cy="36%" r="74%">
                  <stop offset="0" stopColor="#1a5c33" />
                  <stop offset="0.45" stopColor="#113c22" />
                  <stop offset="0.8" stopColor="#081c10" />
                  <stop offset="1" stopColor="#030f08" />
                </radialGradient>
                <radialGradient id="baroque-wedgeA" gradientUnits="userSpaceOnUse" cx="100" cy="60" r="88">
                  <stop offset="0" stopColor="#1b5c33" />
                  <stop offset="0.45" stopColor="#123f24" />
                  <stop offset="1" stopColor="#0a2414" />
                </radialGradient>
                <radialGradient id="baroque-wedgeB" gradientUnits="userSpaceOnUse" cx="100" cy="60" r="88">
                  <stop offset="0" stopColor="#164e2c" />
                  <stop offset="0.45" stopColor="#0f3520" />
                  <stop offset="1" stopColor="#071e10" />
                </radialGradient>
                <radialGradient id="baroque-gold-bright" cx="42%" cy="34%" r="68%">
                  <stop offset="0" stopColor="#fff6c8" />
                  <stop offset="0.45" stopColor="#e9c46a" />
                  <stop offset="0.82" stopColor="#9c7422" />
                  <stop offset="1" stopColor="#3f2d0b" />
                </radialGradient>
                <linearGradient id="baroque-gold-hairline" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#8a6d2a" />
                  <stop offset="0.5" stopColor="#f6e3ae" />
                  <stop offset="1" stopColor="#6e5220" />
                </linearGradient>
                <radialGradient id="baroque-edge" cx="50%" cy="50%" r="50%">
                  <stop offset="0" stopColor="#000000" stopOpacity="0" />
                  <stop offset="0.84" stopColor="#000000" stopOpacity="0" />
                  <stop offset="0.94" stopColor="#010805" stopOpacity="0.4" />
                  <stop offset="1" stopColor="#010805" stopOpacity="0.66" />
                </radialGradient>
                <filter id="neon-glow" x="-45%" y="-45%" width="190%" height="190%">
                  <feGaussianBlur stdDeviation="2.6" result="b" />
                  <feMerge>
                    <feMergeNode in="b" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <pattern id="baroque-damask" width="13" height="13" patternUnits="userSpaceOnUse">
                  <path d="M6.5 1.1 L7.35 5.65 L12 6.5 L7.35 7.35 L6.5 11.9 L5.65 7.35 L1.1 6.5 L5.65 5.65 Z" fill="#f6e3ae" fillOpacity="0.05" />
                </pattern>
              </defs>

              {/* emerald case housing */}
              <circle cx="100" cy="100" r="98.6" fill="url(#baroque-case)" stroke="#050403" strokeWidth="1.5" />
              <circle cx="100" cy="100" r="97.8" fill="none" stroke="url(#baroque-gold-hairline)" strokeWidth="1.5" />
              <circle cx="100" cy="100" r="94.8" fill="none" stroke="#f6e3ae" strokeOpacity="0.5" strokeWidth="1.1" strokeDasharray="0.3 4.95" />

              {/* baroque arabesque band — palmette + scroll tendrils ×16, coin medallions on the diagonals */}
              {Array.from({ length: 16 }, (_, k) => {
                const a = k * 22.5;
                const isCoin = k % 4 === 2;
                return (
                  <g key={k} transform={`rotate(${a} 100 100)`}>
                    {/* pearl beads at ±3.9° */}
                    {[-3.9, 3.9].map((off) => (
                      <g key={`b${off}`} transform={`rotate(${off} 100 100) translate(100 6.1)`}>
                        <circle r="0.66" fill="#f6e3ae" fillOpacity="0.92" stroke="#150d02" strokeWidth="0.3" />
                      </g>
                    ))}
                    {/* olive leaves at ±12.2° */}
                    {[-12.2, 12.2].map((off) => (
                      <g key={`l${off}`} transform={`rotate(${off} 100 100) translate(100 7.6) scale(${off < 0 ? -1 : 1} 1)`}>
                        <path d="M0 0 C 1.35 -1.2 3.15 -1.08 4.4 0.3 C 2.98 1.2 1.36 1.12 0 0 Z" fill="url(#baroque-gold-bright)" fillOpacity="0.95" stroke="#150d02" strokeWidth="0.3" transform="rotate(-16)" />
                      </g>
                    ))}
                    {/* scroll tendrils at ±7.5° */}
                    {[-7.5, 7.5].map((off) => (
                      <g key={`s${off}`} transform={`rotate(${off} 100 100) translate(100 7.9) scale(${off < 0 ? -1 : 1} 1)`}>
                        <path d="M0 2.1 C 0.45 0.2 1.85 -1.35 3.65 -1.75 C 5.45 -2.05 6.9 -0.9 7.2 0.85 C 7.4 2.25 6.25 3.3 4.95 3.05 C 3.95 2.85 3.55 1.4 4.35 0.6" fill="none" stroke="url(#baroque-gold-hairline)" strokeWidth="1.05" strokeLinecap="round" />
                      </g>
                    ))}
                    {isCoin ? (
                      /* coin medallion on the diagonals */
                      <g transform="translate(100 8.35)">
                        <circle r="3.55" fill="url(#baroque-gold-bright)" stroke="#150d02" strokeWidth="0.65" />
                        <circle r="2.55" fill="none" stroke="#241a06" strokeWidth="0.42" strokeOpacity="0.75" />
                        <text y="0.4" textAnchor="middle" dominantBaseline="middle" fontSize="3.6" fontWeight="800" fill="#241a06" fontFamily="ui-sans-serif, system-ui, Arial">$</text>
                      </g>
                    ) : (
                      /* grand palmette */
                      <g transform="translate(100 8.6) scale(1.55)">
                        <path d="M0,-5.6 C 1.5,-3.4 3.4,-2.4 5.4,-1.7 C 3.0,-1.15 1.8,0.6 2.0,2.6 C 0.7,1.4 -0.7,1.4 -2.0,2.6 C -1.8,0.6 -3.0,-1.15 -5.4,-1.7 C -3.4,-2.4 -1.5,-3.4 0,-5.6 Z" fill="url(#baroque-gold-bright)" stroke="#150d02" strokeWidth="0.42" strokeLinejoin="round" />
                        <path d="M0,-8.2 C 0.75,-6.9 1.9,-6.25 3.0,-5.9 C 1.65,-5.55 0.9,-4.35 1.0,-2.8" fill="none" stroke="url(#baroque-gold-hairline)" strokeWidth="0.55" strokeLinecap="round" strokeOpacity="0.9" />
                        <circle cx="0" cy="-2.1" r="0.72" fill="#fff6c8" fillOpacity="0.9" />
                      </g>
                    )}
                  </g>
                );
              })}
              <circle cx="100" cy="100" r="92.6" fill="none" stroke="url(#baroque-gold-hairline)" strokeWidth="0.8" strokeOpacity="0.8" />
              <circle cx="100" cy="100" r="88.1" fill="none" stroke="url(#baroque-gold-hairline)" strokeWidth="0.8" strokeOpacity="0.8" />

              {/* neon emerald double ring + gold spine */}
              <circle cx="100" cy="100" r="86.8" fill="none" stroke="#10e28e" strokeWidth="2.7" strokeOpacity="0.95" filter="url(#neon-glow)" />
              <circle cx="100" cy="100" r="84.3" fill="none" stroke="url(#baroque-gold-hairline)" strokeWidth="1.5" />
              <circle cx="100" cy="100" r="82.2" fill="none" stroke="#8affce" strokeWidth="1.15" strokeOpacity="0.9" filter="url(#neon-glow)" />

              {/* face */}
              <circle cx="100" cy="100" r="80" fill="url(#baroque-face)" />

              {/* wedges */}
              {slices.map((s, i) => {
                const r = 80;
                const cx = 100;
                const cy = 100;
                const labelR = 51.5;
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
                const sym = symbolFor(s.value);
                return (
                  <g key={i}>
                    <path
                      d={`M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${big} 1 ${x1},${y1} Z`}
                      fill={i % 2 === 0 ? "url(#baroque-wedgeA)" : "url(#baroque-wedgeB)"}
                    />
                    <g transform={`rotate(${uprightRotation} ${lx} ${ly})`}>
                      <text
                        x={lx}
                        y={ly - 3.4}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize="15.5"
                        fill={sym.glow}
                        style={{ filter: `drop-shadow(0 0 4.5px ${sym.glow})` }}
                        fontFamily="ui-serif, Georgia, serif"
                      >
                        {sym.glyph}
                      </text>
                      <text
                        x={lx}
                        y={ly + 9.6}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        direction="ltr"
                        unicodeBidi="embed"
                        fontSize="8.4"
                        fontWeight="800"
                        letterSpacing="0.06em"
                        fill="#eef6ec"
                        fillOpacity="0.92"
                        fontFamily="var(--font-display), ui-monospace, monospace"
                      >
                        <tspan direction="ltr" style={{ unicodeBidi: "isolate" }}>
                          ${money(s.value)}
                        </tspan>
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* damask engine-turning */}
              <circle cx="100" cy="100" r="80" fill="url(#baroque-damask)" opacity="0.6" />

              {/* engraved separators — dark groove + gold hairline */}
              {sectors.map((_, i) => {
                const a = (i * 360) / sectors.length;
                const rad = (a * Math.PI) / 180;
                const sx = 100 + 24 * Math.sin(rad);
                const sy = 100 - 24 * Math.cos(rad);
                const ex = 100 + 80 * Math.sin(rad);
                const ey = 100 - 80 * Math.cos(rad);
                return (
                  <g key={`sep-${i}`}>
                    <line x1={sx.toFixed(2)} y1={sy.toFixed(2)} x2={ex.toFixed(2)} y2={ey.toFixed(2)} stroke="#021007" strokeWidth="1.6" strokeOpacity="0.85" />
                    <line x1={sx.toFixed(2)} y1={sy.toFixed(2)} x2={ex.toFixed(2)} y2={ey.toFixed(2)} stroke="url(#baroque-gold-hairline)" strokeWidth="0.55" strokeOpacity="0.6" />
                  </g>
                );
              })}

              {/* chapter dots */}
              <circle cx="100" cy="100" r="70.5" fill="none" stroke="#f6e3ae" strokeOpacity="0.3" strokeWidth="2.1" strokeDasharray="0.55 5.08" />

              {/* twinkle sparkles on the face */}
              {[[18, 12], [64, 30], [112, 18], [158, 32], [205, 20], [252, 34], [296, 14], [338, 28]].map(([a, r], i) => {
                const rad = (a * Math.PI) / 180;
                const x = 100 + r * Math.sin(rad);
                const y = 100 - r * Math.cos(rad);
                return (
                  <path key={i} className="sparkle" style={{ animationDelay: `${(i * 0.31).toFixed(2)}s` }}
                    d="M0 -2.6 L0.62 -0.62 L2.6 0 L0.62 0.62 L0 2.6 L-0.62 0.62 L-2.6 0 L-0.62 -0.62 Z"
                    fill="#fffbe0" stroke="#e9c46a" strokeWidth="0.35" strokeOpacity="0.8"
                    transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} />
                );
              })}

              {/* face vignette */}
              <circle cx="100" cy="100" r="80" fill="url(#baroque-edge)" />
            </svg>
          </button>

          {/* ── medallion — static BETX emblem at the exact geometric center ── */}
          <svg viewBox="0 0 200 200" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            <defs>
              <linearGradient id="hub-gold1" x1="16%" y1="5%" x2="84%" y2="97%">
                <stop offset="0" stopColor="#fbe79a" />
                <stop offset="0.2" stopColor="#e3c06a" />
                <stop offset="0.43" stopColor="#a8813a" />
                <stop offset="0.66" stopColor="#57451f" />
                <stop offset="0.82" stopColor="#c8a354" />
                <stop offset="1" stopColor="#2e2109" />
              </linearGradient>
              <radialGradient id="hub-gold2" cx="42%" cy="34%" r="68%">
                <stop offset="0" stopColor="#fff6c8" />
                <stop offset="0.5" stopColor="#e3c06a" />
                <stop offset="1" stopColor="#5e4a1a" />
              </radialGradient>
              <radialGradient id="hub-emerald" cx="43%" cy="35%" r="74%">
                <stop offset="0" stopColor="#1d5a33" />
                <stop offset="0.4" stopColor="#10351f" />
                <stop offset="0.78" stopColor="#081f11" />
                <stop offset="1" stopColor="#030e07" />
              </radialGradient>
              <linearGradient id="hub-chamfer" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#8a6d2a" />
                <stop offset="0.5" stopColor="#f6e3ae" />
                <stop offset="1" stopColor="#6e5220" />
              </linearGradient>
            </defs>

            {/* gasket */}
            <circle cx="100" cy="100" r="29.7" fill="#04070a" stroke="#0b0703" strokeWidth="0.8" />
            {/* layer 1 — wide gold annulus, bright-to-bronze diagonal gradient */}
            <path fillRule="evenodd" fill="url(#hub-gold1)" stroke="#150d02" strokeWidth="0.7"
              d="M100,70.6 A29.4,29.4 0 1,0 99.99,70.6 Z M100,75.9 A24.1,24.1 0 1,1 100.01,75.9 Z" />
            <circle cx="100" cy="100" r="29.15" fill="none" stroke="#fff6c8" strokeOpacity="0.5" strokeWidth="0.55" />
            <circle cx="100" cy="100" r="24.35" fill="none" stroke="url(#hub-chamfer)" strokeWidth="1" />

            {/* layer 2 — engraved shadow line on the annulus */}
            <circle cx="100" cy="100" r="26.75" fill="none" stroke="#150d02" strokeOpacity="0.5" strokeWidth="5.2" strokeDasharray="0.4 13.62" />

            {/* layer 3 — 12 symmetric arabesque ornaments on the ring (mirrors 12-sector symmetry) */}
            {Array.from({ length: 12 }, (_, k) => {
              const a = k * 30;
              return (
                <g key={k} transform={`rotate(${a} 100 100) translate(100 73.28) scale(0.62)`}>
                  <path d="M0,-3.4 C 0.95,-2.05 2.05,-1.4 3.3,-1.0 C 1.85,-0.6 1.15,0.4 1.3,1.75 C 0.4,0.95 -0.4,0.95 -1.3,1.75 C -1.15,0.4 -1.85,-0.6 -3.3,-1.0 C -2.05,-1.4 -0.95,-2.05 0,-3.4 Z" fill="url(#hub-gold2)" stroke="#150d02" strokeWidth="0.42" strokeLinejoin="round" />
                  <circle cy="-0.62" r="0.42" fill="#fff6c8" fillOpacity="0.9" />
                </g>
              );
            })}

            {/* layer 4 — dark emerald dome with guilloché azurage rings */}
            <circle cx="100" cy="100" r="23.2" fill="url(#hub-emerald)" stroke="#050403" strokeWidth="1" />
            {[4.6, 7.7, 10.8, 13.9, 17.0, 20.1].map((r) => (
              <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#baf3d0" strokeOpacity="0.055" strokeWidth="0.72" />
            ))}
            <circle cx="100" cy="100" r="23.2" fill="none" stroke="#000000" strokeOpacity="0.52" strokeWidth="2.3" />
            <ellipse cx="100" cy="94.3" rx="13.2" ry="6.1" fill="#d2ffe2" opacity="0.09" />
          </svg>

          {/* ── pointer — Breguet gold hand ─────────────────────────── */}
          <div className="pointer-shadow absolute left-1/2 top-[-11px] z-20 -translate-x-1/2" aria-hidden>
            <svg width="44" height="58" viewBox="0 0 44 58">
              <defs>
                <linearGradient id="baroque-hand" x1="0" y1="0" x2="0.35" y2="1">
                  <stop offset="0" stopColor="#fff3c4" />
                  <stop offset="0.35" stopColor="#e9c46a" />
                  <stop offset="0.72" stopColor="#a8792b" />
                  <stop offset="1" stopColor="#57451f" />
                </linearGradient>
                <radialGradient id="baroque-boss" cx="42%" cy="35%" r="68%">
                  <stop offset="0" stopColor="#fff8d8" />
                  <stop offset="0.55" stopColor="#e9c46a" />
                  <stop offset="1" stopColor="#4a3a17" />
                </radialGradient>
              </defs>
              <path d="M22 2.5 C 26.4 10.5 27.3 21 25.4 32.6 L 22 39.5 L 18.6 32.6 C 16.7 21 17.6 10.5 22 2.5 Z" fill="url(#baroque-hand)" stroke="#150d02" strokeWidth="1.15" strokeLinejoin="round" />
              <circle cx="22" cy="12.6" r="5.1" fill="#0a2414" stroke="url(#baroque-hand)" strokeWidth="2.15" />
              <path d="M22 39.5 L 22 47.5" stroke="url(#baroque-hand)" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="22" cy="49.5" r="2.9" fill="url(#baroque-boss)" stroke="#150d02" strokeWidth="0.9" />
            </svg>
          </div>

          {/* ── hub — BETX medallion dome ─────────────────────────── */}
          <button
            type="button"
            onClick={() => void doSpin()}
            disabled={isDisabled}
            aria-label={pendingMessage ?? d.wheel.spin}
            aria-disabled={!canSpin}
            aria-busy={Boolean(pendingMessage || spinning)}
            className={`btn-hub-medallion focus-ring absolute left-1/2 top-1/2 z-10 flex h-[17.5%] w-[17.5%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-center text-[clamp(0.78rem,1.85vw+0.35rem,1.2rem)] font-black leading-none disabled:opacity-70 ${
              !canSpin ? "cursor-not-allowed opacity-70" : ""
            }`}
            style={{ clipPath: "circle(50% at 50% 50%)" }}
          >
            BETX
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