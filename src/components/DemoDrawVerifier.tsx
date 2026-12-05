"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/client";
import {
  DEMO_DRAW_PROOF_KEY,
  demoDrawIndex,
  loadDemoDrawProof,
  type DemoDrawProof,
} from "@/lib/demoSession";

let cachedRaw: string | null = null;
let cachedRoundId: number | null = null;
let cachedProof: DemoDrawProof | null = null;

function subscribe() {
  return () => {};
}

function getCachedProof(roundId: number): DemoDrawProof | null {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(DEMO_DRAW_PROOF_KEY);
  if (raw !== cachedRaw || roundId !== cachedRoundId) {
    cachedRaw = raw;
    cachedRoundId = roundId;
    cachedProof = raw ? loadDemoDrawProof(roundId) : null;
  }
  return cachedProof;
}

export function DemoDrawVerifier({ roundId }: { roundId: number }) {
  const { d } = useI18n();
  const getSnapshot = useCallback(() => getCachedProof(roundId), [roundId]);
  const proof = useSyncExternalStore(subscribe, getSnapshot, () => null);

  const v = d.verification;
  if (!proof) {
    return <p className="text-mint">{v.pendingText}</p>;
  }

  const expectedIndex = demoDrawIndex(proof.roundId, proof.serials);
  const pass = expectedIndex === proof.index && proof.serials[proof.index] === proof.winningSerial;

  return (
    <div className="space-y-4">
      <p className="text-sm text-foil">{pass ? v.pass : v.fail}</p>
      <p className="rounded-xl border border-foil/30 bg-foil/[0.06] px-4 py-3 text-[12px] leading-6 text-mint">
        {d.draw.demoNotice}
      </p>
      <p className="micro text-mint">{v.commitment}</p>
      <p dir="ltr" className="break-all font-display text-[13px] text-white">{proof.seed}</p>
      <p className="micro text-mint">{v.winningSerial}</p>
      <p dir="ltr" className="break-all font-display text-[13px] text-white">{proof.winningSerial}</p>
      {proof.winnerName ? (
        <>
          <p className="micro text-mint">{v.owner ?? "Winner"}</p>
          <p className="text-[13px] text-white">{proof.winnerName}</p>
        </>
      ) : null}
      {proof.winnerAccount ? (
        <>
          <p className="micro text-mint">Account</p>
          <p dir="ltr" className="break-all font-display text-[13px] text-white">{proof.winnerAccount}</p>
        </>
      ) : null}
      {proof.winnerWalletAddress ? (
        <>
          <p className="micro text-mint">{v.wallet ?? "Wallet"}</p>
          <p dir="ltr" className="break-all font-display text-[13px] text-white">{proof.winnerWalletAddress}</p>
        </>
      ) : null}
      <p className="micro text-mint">{v.serial}</p>
      <pre dir="ltr" className="max-h-64 overflow-auto rounded-xl border border-rule bg-black/40 p-4 text-[12px] leading-6 text-mint">
        {proof.serials.join("\n")}
      </pre>
      <p className="pt-2 text-sm text-mint">
        {proof.index + 1} / {proof.serials.length}
      </p>
    </div>
  );
}
