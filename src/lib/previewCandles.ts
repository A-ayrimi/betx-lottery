import {
  buildCandles,
  summarizeCandles,
  FIVE_MIN,
  type VaultBalanceEvent,
  type VaultCandle,
  type VaultPayload,
  type VaultTf,
} from "./candleSeries.ts";

const DEFAULT_INITIAL = 20;

interface PreviewOutflow {
  ts: number;
  amount: number;
  kind: string;
}

export interface PreviewVaultOptions {
  current?: number;
  initial?: number;
  floor?: number;
  outflows?: readonly PreviewOutflow[];
  includeDemoOutflows?: boolean;
}

interface PayoutRule {
  every: number;
  amount: number;
  kind: string;
}

interface Shape {
  count: number;
  step: number;
  seed: number;
  rounds: number;
  payouts: readonly PayoutRule[];
}

const SHAPES: Record<VaultTf, Shape> = {
  "5m": {
    count: 36,
    step: FIVE_MIN,
    seed: 29,
    rounds: 1,
    payouts: [
      { every: 6, amount: 4, kind: "prize" },
      { every: 11, amount: 5.5, kind: "wheel" },
    ],
  },
};

function seeded(seed: number) {
  let x = seed >>> 0;
  return () => {
    x += 0x6d2b79f5;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function r2(value: number) {
  return Math.round(value * 100) / 100;
}

export function previewInitialCapital() {
  const raw = Number(process.env.VAULT_INITIAL);
  return Number.isFinite(raw) && raw > 0 ? r2(raw) : DEFAULT_INITIAL;
}

function demoOutflows(tf: VaultTf, nowMs: number, rand: () => number): PreviewOutflow[] {
  const shape = SHAPES["5m"];
  const nowBucket = Math.floor(nowMs / shape.step) * shape.step;
  const firstBucket = nowBucket - (shape.count - 1) * shape.step;
  const out: PreviewOutflow[] = [];
  for (let i = 0; i < shape.count; i++) {
    const bucketStart = firstBucket + i * shape.step;
    for (const rule of shape.payouts) {
      if ((i + 1) % rule.every !== 0) continue;
      out.push({
        ts: bucketStart + Math.floor(shape.step * 0.72),
        amount: r2(rule.amount * (0.85 + rand() * 0.3)),
        kind: rule.kind,
      });
    }
  }
  return out;
}

export function previewVaultEvents(
  tf: VaultTf,
  nowMs = Date.now(),
  options: PreviewVaultOptions = {},
): VaultBalanceEvent[] {
  const shape = SHAPES["5m"];
  const rand = seeded(shape.seed);
  const nowBucket = Math.floor(nowMs / shape.step) * shape.step;
  const firstBucket = nowBucket - (shape.count - 1) * shape.step;
  const initial = options.initial ?? previewInitialCapital();
  const current = options.current ?? initial;
  const includeOutflows = options.includeDemoOutflows ?? false;
  const outflows = options.outflows
    ? [...options.outflows]
    : includeOutflows
      ? demoOutflows(tf, nowMs, rand)
      : [];
  const totalOutflow = r2(outflows.reduce((sum, outflow) => sum + Math.max(0, outflow.amount), 0));
  const netGrowth = r2(current - initial);
  const totalInflow = Math.max(0, r2(netGrowth + totalOutflow));
  const weights = Array.from({ length: shape.count }, (_, i) => {
    const progress = i / Math.max(1, shape.count - 1);
    return 0.75 + progress * 0.9 + rand() * 0.45;
  });
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  let allocated = 0;
  const inflows: VaultBalanceEvent[] = [];

  for (let i = 0; i < shape.count; i++) {
    const bucketStart = firstBucket + i * shape.step;
    for (let round = 0; round < shape.rounds; round++) {
      const weighted =
        i === shape.count - 1 && round === shape.rounds - 1
          ? r2(totalInflow - allocated)
          : r2((totalInflow * weights[i]) / (weightTotal * shape.rounds));
      if (weighted <= 0) continue;
      allocated = r2(allocated + weighted);
      inflows.push({
        ts: bucketStart + Math.floor(((round + 1) / (shape.rounds + 1)) * shape.step),
        delta: weighted,
        balanceAfter: 0,
        kind: "treasury_contribution",
      });
    }
  }

  const all = [
    ...inflows,
    ...outflows.map((outflow) => ({
      ts: outflow.ts,
      delta: -Math.max(0, r2(outflow.amount)),
      balanceAfter: 0,
      kind: outflow.kind,
    })),
  ].sort((a, b) => a.ts - b.ts || (a.kind ?? "").localeCompare(b.kind ?? ""));

  let balance = initial;
  for (const event of all) {
    balance = r2(Math.max(initial, balance + event.delta));
    event.balanceAfter = balance;
  }

  if (all.length > 0) {
    all[all.length - 1].balanceAfter = r2(current);
  }

  if (false) {
    const byBucket = new Map<number, VaultBalanceEvent>();
    for (const event of all) {
      byBucket.set(Math.floor(event.ts / shape.step) * shape.step, event);
    }
    for (const event of byBucket.values()) event.roundBoundary = true;
  }

  return all;
}

export function previewVaultCandles(
  tf: VaultTf,
  nowMs = Date.now(),
  options: PreviewVaultOptions = {},
): VaultCandle[] {
  const initial = options.initial ?? previewInitialCapital();
  const current = options.current ?? initial;
  const floor = Math.max(initial, options.floor ?? initial);
  return buildCandles(
    previewVaultEvents(tf, nowMs, { ...options, initial, current }),
    tf,
    nowMs,
    initial,
    SHAPES["5m"].count,
    current,
    floor,
  );
}

export function previewVaultPayload(
  tf: VaultTf,
  nowMs = Date.now(),
  current = previewInitialCapital(),
  initial = previewInitialCapital(),
  floor = initial,
): VaultPayload {
  const candles = previewVaultCandles(tf, nowMs, { current, initial, floor });
  return {
    ok: true,
    tf,
    candles,
    summary: summarizeCandles(candles, current, initial, floor),
    updatedAt: new Date(nowMs).toISOString(),
  };
}