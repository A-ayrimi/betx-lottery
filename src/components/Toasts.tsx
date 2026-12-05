"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { burstFrom } from "@/lib/dollarFx";
import { AnimatePresence, motion } from "framer-motion";
import { useApp } from "./AppProvider";
import { usd } from "@/lib/format";
import { useI18n } from "@/i18n/client";
import {
  chunkSerial,
  drawCandidateSerial,
  drawStageAt,
  drawStageProgress,
  DRAW_STAGE_MS,
  DRAW_STAGES,
  verifyDrawProof,
  winnerAccount,
  winnerWallet,
} from "@/lib/drawReveal.ts";
import type { DrawResult } from "@/lib/types";
import { PurchaseReceipt } from "./TicketDetails";

const ISOLATE = { unicodeBidi: "isolate" } as const;

export function Toasts() {
  const { toast, draw, setDraw, lastPurchase, clearLastPurchase, state } = useApp();
  const { dir } = useI18n();
  const showDraw = Boolean(
    draw &&
      state?.round?.id != null &&
      (draw.roundId === state.round.id || draw.roundId === state.round.id - 1),
  );

  return (
    <>
      <AnimatePresence>
        {toast ? (
          <motion.div
            key={toast}
            initial={{ opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[80] mx-auto w-fit max-w-[92vw] rounded-xl border border-neon/30 bg-[#0b1512]/95 px-5 py-3 text-sm text-mint shadow-[0_24px_60px_-20px_rgba(16,226,142,0.55)] backdrop-blur lg:bottom-5"
            dir={dir}
            role="status"
          >
            <span className="text-neon-2">◆</span> {toast}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {showDraw && draw ? (
          <motion.div
            className="fixed inset-0 z-[90] flex items-center justify-center overflow-hidden bg-[#04100c]/85 px-4 py-4 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <DrawReveal key={draw.roundId} draw={draw} onClose={() => setDraw(null)} />
          </motion.div>
        ) : null}
      </AnimatePresence>

      {lastPurchase && !draw ? (
        <PurchaseReceipt
          serials={lastPurchase.serials}
          roundId={lastPurchase.roundId}
          transactionReference={lastPurchase.transactionReference}
          onClose={clearLastPurchase}
        />
      ) : null}
    </>
  );
}

function SerialSlot({ value, pending }: { value: string; pending: boolean }) {
  return (
    <span
      dir="ltr"
      style={ISOLATE}
      title={value}
      aria-label={value}
      className={`font-display block w-full max-w-full overflow-hidden text-center text-[clamp(0.55rem,2.6vw,0.9rem)] font-bold leading-tight tracking-[0.01em] ${pending ? "opacity-80" : ""}`}
    >
      <span className="block max-w-full whitespace-nowrap">{value}</span>
    </span>
  );
}

function DrawReveal({ draw, onClose }: { draw: DrawResult; onClose: () => void }) {
  const { d, t, href, n, locale } = useI18n();
  const serials = useMemo(() => (draw.serials?.length ? draw.serials : [draw.winningSerial]), [draw.serials, draw.winningSerial]);
  const [instant] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [elapsed, setElapsed] = useState(0);
  const [done, setDone] = useState(false);
  const [started, setStarted] = useState(true);
  const [spinDurationMs] = useState(() => 18000 + Math.floor(Math.random() * 14000));
  const columns = useMemo(() => {
    const cols: string[][] = [[], [], []];
    serials.forEach((s, i) => cols[i % 3].push(s));
    return cols;
  }, [serials]);
  const proofFingerprint = JSON.stringify([draw.roundId, draw.seedHash, draw.serverSeed, serials, draw.winningSerial]);
  const [verifiedProof, setVerifiedProof] = useState<{ fingerprint: string; valid: boolean } | null>(null);
  const proofStatus = draw.demo
    ? "demo"
    : verifiedProof?.fingerprint === proofFingerprint
      ? verifiedProof.valid
        ? "verified"
        : "failed"
      : "checking";
  const slotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (draw.demo) return;
    let cancelled = false;
    void verifyDrawProof({
      roundId: draw.roundId,
      seedHash: draw.seedHash,
      serverSeed: draw.serverSeed,
      serials,
      winningSerial: draw.winningSerial,
    })
      .then((valid) => {
        if (!cancelled) setVerifiedProof({ fingerprint: proofFingerprint, valid });
      })
      .catch((error: unknown) => {
        console.error("Draw proof verification failed", error);
        if (!cancelled) setVerifiedProof({ fingerprint: proofFingerprint, valid: false });
      });
    return () => {
      cancelled = true;
    };
  }, [draw.demo, draw.roundId, draw.seedHash, draw.serverSeed, draw.winningSerial, proofFingerprint, serials]);

  useEffect(() => {
    if (!started || done || (proofStatus !== "verified" && proofStatus !== "demo")) return;
    if (instant) return;
    let frame = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const value = Math.min(spinDurationMs, now - startedAt);
      setElapsed(value);
      if (value >= spinDurationMs) {
        setDone(true);
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [instant, done, proofStatus, started]);

  useEffect(() => {
    if (!done || instant) return;
    const lost = (draw.yourTickets ?? 0) > 0 && !draw.youWon;
    if (!lost) burstFrom(slotRef.current, { count: draw.youWon ? 32 : 10, power: draw.youWon ? 1.5 : 0.8 });
  }, [done, instant, draw.youWon, draw.yourTickets]);

  const participated = (draw.yourTickets ?? 0) > 0;
  const stage = !started
    ? proofStatus === "verified" || proofStatus === "demo"
      ? "scan"
      : "verify"
    : done
      ? "reveal"
      : drawStageAt(elapsed);
  const stageProgress = started ? (done ? 1 : drawStageProgress(elapsed, stage)) : 0;
  const stageIndex = DRAW_STAGES.indexOf(stage);
  const stageLabel = stage === "verify"
    ? d.draw.stageVerify
    : stage === "scan"
      ? d.draw.stageScan
      : stage === "decelerate"
        ? d.draw.stageFinal
        : d.draw.stageReveal;
  const shown = !started
    ? "••••••••"
    : done
      ? draw.winningSerial
      : drawCandidateSerial(serials, draw.winningSerial, elapsed);
  const wallet = winnerWallet(draw);
  const account = winnerAccount(draw);
  const closeDraw = () => {
    onClose();
    if (typeof document !== "undefined") {
      document.getElementById("pool")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  const startReveal = () => {
    setStarted(true);
    if (instant) {
      setElapsed(DRAW_STAGE_MS);
      setDone(true);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 28, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      className={`relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border bg-[#0b1512] p-4 sm:p-6 text-center ${
        done && draw.youWon ? "border-foil/70 shadow-[0_0_80px_-10px_rgba(233,196,106,0.55)]" : "border-foil/40"
      }`}
      role="dialog"
      aria-modal="true"
      aria-live="polite"
    >
      <div className="guilloche pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative">
        <div className="-mx-4 -mt-4 mb-4 flex items-center justify-between gap-3 border-b border-rule/60 bg-[#0b1512]/95 px-4 py-3 text-start sm:-mx-6 sm:-mt-6 sm:px-6">
          <p className="micro min-w-0 text-foil">{d.draw.kicker}</p>
          <button
            type="button"
            onClick={closeDraw}
            aria-label={d.draw.close}
            className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-foil/40 px-3 py-1.5 text-[11px] font-bold text-foil transition-colors hover:bg-foil/10"
          >
            <span aria-hidden="true">←</span>
            <span>{d.draw.close}</span>
          </button>
        </div>
        <h3 className="text-2xl font-black leading-tight text-white">{t(d.draw.title, { n: n(draw.roundId) })}</h3>
        <p className="micro mt-2 text-neon-2" aria-live="polite">{stageLabel}</p>
        <div className="mx-auto mt-3 flex max-w-[280px] items-center gap-1.5" aria-hidden="true">
          {DRAW_STAGES.map((item, index) => (
            <span
              key={item}
              className={`h-1 flex-1 overflow-hidden rounded-full ${index <= stageIndex ? "bg-foil/45" : "bg-rule"}`}
            >
              <span
                className="block h-full bg-foil transition-[width] duration-150"
                style={{ width: index < stageIndex ? "100%" : index === stageIndex ? `${stageProgress * 100}%` : "0%" }}
              />
            </span>
          ))}
        </div>

        <div ref={slotRef} className="perf stub-fill mx-auto mt-7 w-full max-w-[22rem] rounded-xl px-3 py-4 text-[#161206] sm:px-4">
          <p className="micro text-[#4a3a12]">{done ? d.draw.winner : started ? d.draw.shuffling : d.draw.stageVerify}</p>
          <div className="mt-2">
            <SerialSlot value={shown} pending={!done} />
          </div>
        </div>

        {proofStatus === "checking" ? (
          <p className="mt-4 text-sm text-mint" role="status">{d.draw.proofChecking}</p>
        ) : proofStatus === "failed" ? (
          <div className="mt-4 rounded-xl border border-red-400/40 bg-red-950/20 px-4 py-3 text-start" role="alert">
            <p className="text-sm font-bold text-red-200">{d.draw.proofFailed}</p>
            <a href={href(`/verify/${draw.roundId}`)} className="mt-2 inline-block text-[12px] text-neon-2 hover:underline">
              {draw.demo ? d.board.verifyDemo : d.board.verify}
            </a>
          </div>
        ) : !done ? (
          <div className="mt-4 space-y-3 text-start">
            <p className={`rounded-xl border px-4 py-3 text-sm ${draw.demo ? "border-foil/30 bg-foil/[0.06] text-foil" : "border-neon/30 bg-neon/[0.05] text-neon-2"}`}>
              {draw.demo ? d.draw.demoNotice : d.draw.proofVerified}
            </p>
            {!draw.demo && draw.seedHash ? (
              <div className="rounded-xl border border-rule bg-black/25 px-4 py-3">
                <p className="micro text-mint">{d.pool.fairHash}</p>
                <p dir="ltr" style={ISOLATE} className="mt-1 break-all font-mono text-[11px] text-white">{draw.seedHash}</p>
              </div>
            ) : null}
            {!draw.demo && draw.serverSeed ? (
              <div className="rounded-xl border border-rule bg-black/25 px-4 py-3">
                <p className="micro text-mint">{d.draw.serverSeed}</p>
                <p dir="ltr" style={ISOLATE} className="mt-1 break-all font-mono text-[11px] text-white">{draw.serverSeed}</p>
              </div>
            ) : null}
            <div className="rounded-xl border border-rule bg-black/25 px-4 py-3">
              <p className="micro text-mint">{t(d.draw.ticketList, { n: n(serials.length) })}</p>
              <div style={{ perspective: "900px" }} className="mt-2 overflow-hidden rounded-xl border border-foil/30 bg-[#040d09]/90 p-2 shadow-inner">
                <div style={{ transform: "rotateX(16deg)", transformStyle: "preserve-3d" }} className="grid max-h-36 grid-cols-3 gap-1.5 overflow-hidden">
                {columns.map((col, colIdx) => {
                  const animClass =
                    started && !done
                      ? colIdx === 1
                        ? "animate-reel-down"
                        : "animate-reel-up"
                      : "";
                  const items = started && !done ? [...col, ...col] : col;
                  return (
                    <div key={colIdx} className="overflow-hidden">
                      <div className={`flex flex-col gap-1.5 ${animClass}`}>
                        {items.map((serial, idx) => (
                          <span
                            key={`${colIdx}-${serial}-${idx}`}
                            dir="ltr"
                            style={ISOLATE}
                            className={`truncate rounded-md border px-2 py-1 text-center font-mono text-[10px] ${
                              done && serial === draw.winningSerial
                                ? "border-foil bg-foil/15 text-foil"
                                : "border-rule text-mint"
                            }`}
                          >
                            {serial}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={startReveal}
              className="focus-ring btn-foil w-full rounded-xl px-4 py-3 text-sm font-bold"
            >
              {d.draw.beginReveal}
            </button>
          </div>
        ) : !done ? (
          <button
            type="button"
            onClick={() => {
              setElapsed(DRAW_STAGE_MS);
              setDone(true);
            }}
            className="focus-ring mt-4 rounded-xl border border-foil/40 px-4 py-2 text-[12px] font-bold text-foil transition-colors hover:bg-foil/10"
          >
            {d.draw.skip}
          </button>
        ) : (
          <p className="mt-3 text-[11px] leading-5 text-mint/70">{d.draw.next}</p>
        )}

        <AnimatePresence>
          {done ? (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              {draw.youWon ? (
                <p className="gold-text mt-6 text-4xl font-black">{d.draw.youWon}</p>
              ) : (
                <p className="mt-6 text-2xl font-black text-white">{draw.winnerName}</p>
              )}

              {participated && !draw.youWon ? (
                <div className="mt-4 rounded-xl border border-rule bg-black/25 px-4 py-3 text-start">
                  <p className="text-sm font-bold text-white">{d.draw.lost}</p>
                  <p className="mt-1 text-[13px] leading-6 text-mint">{t(d.draw.lostBody, { n: n(draw.yourTickets ?? 0) })}</p>
                </div>
              ) : null}

              <div className="mt-4 rounded-xl border border-foil/30 bg-foil/[0.06] px-4 py-3 text-start">
                <p className="micro text-foil">{d.draw.winnerAccount}</p>
                <p dir="ltr" style={ISOLATE} className="font-display tnum mt-1 break-words text-[13px] text-white">{wallet}</p>
                {account !== wallet ? (
                  <p dir="ltr" style={ISOLATE} className="mt-1 text-[12px] text-mint">{account}</p>
                ) : null}
              </div>

              {draw.demo ? (
                <p className="mt-4 rounded-xl border border-foil/30 bg-foil/[0.06] px-4 py-3 text-[12px] leading-6 text-mint">
                  {d.draw.demoNotice}
                </p>
              ) : null}
              {!draw.demo ? (
                <p className="mt-4 rounded-xl border border-neon/30 bg-neon/[0.05] px-4 py-3 text-[12px] leading-6 text-neon-2">
                  {d.draw.proofVerified}
                </p>
              ) : null}

              <div className="mt-6 grid grid-cols-1 gap-3 text-center">
                <div className="panel rounded-xl border border-foil/35 p-4">
                  <p className="micro text-mint">{d.pool.prize}</p>
                  <p dir="ltr" style={ISOLATE} className="font-display tnum mt-1 text-center text-2xl text-foil">{usd(draw.prize, locale)}</p>
                </div>
                <div className="panel rounded-xl p-3">
                  <p className="micro text-mint">{d.draw.winningTicket}</p>
                  <div className="mt-1 flex justify-center text-white">
                    <SerialSlot value={draw.winningSerial} pending={false} />
                  </div>
                </div>
              </div>

              <button type="button" onClick={closeDraw} className="btn-neon focus-ring mt-7 w-full rounded-xl px-6 py-3.5 text-base font-bold">
                {d.draw.close}
              </button>
              <a href={href(`/verify/${draw.roundId}`)} className="mt-3 inline-block text-[12px] text-neon-2 hover:underline">
                {draw.demo ? d.board.verifyDemo : d.board.verify}
              </a>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
