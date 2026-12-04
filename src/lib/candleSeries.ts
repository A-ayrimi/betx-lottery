import { roundMoney } from "./tierAccounting.ts";

export const FIVE_MIN = 300_000;
export const VAULT_TF = ["5m"] as const;
export type VaultTf = "5m";

export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export interface VaultBalanceEvent {
  ts: number;
  delta: number;
  balanceAfter: number;
  roundBoundary?: boolean;
  kind?: string;
}

export interface VaultCandle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  volume: number;
  fees: number;
  n: number;
  inflow?: number;
  outflow?: number;
}

export interface VaultSummary {
  current: number;
  change: number;
  changePct: number;
  high: number;
  low: number;
  volume: number;
  fees: number;
  count: number;
  initialCapital: number;
  vaultFloor?: number;
}

export interface VaultPayload {
  ok: true;
  tf: VaultTf;
  candles: VaultCandle[];
  summary: VaultSummary;
  updatedAt: string;
}

function r2(value: number) {
  return roundMoney(value);
}

export function reconcileCandles(candles: readonly VaultCandle[], current: number, initial: number, floor = initial): VaultCandle[] {
  if (!candles.length) return [];
  const out = candles.map((candle) => ({ ...candle }));
  const floorVal = r2(Math.max(0, floor));
  const target = r2(Math.max(0, current));
  const minBase = floorVal;
  let prevClose = r2(Math.max(minBase, out[0].o));
  for (let i = 0; i < out.length; i++) {
    const candle = out[i];
    const outflow = r2(Math.max(0, candle.outflow ?? 0));
    const inflow = r2(Math.max(0, candle.inflow ?? 0));
    const n = candle.n ?? 0;
    const rawOpen = i === 0 ? prevClose : r2(Math.max(minBase, candle.o ?? prevClose));
    const open = r2(Math.max(minBase, rawOpen));
    let close: number;
    if (outflow > 0) {
      const candidateClose = r2(open + inflow - outflow);
      close = r2(Math.max(minBase, Math.min(open, candidateClose)));
    } else if (n > 0) {
      close = r2(Math.max(minBase, open, candle.c ?? open, candle.h ?? open));
    } else {
      close = open;
    }
    const high = r2(Math.max(minBase, candle.h ?? open, open, close));
    const rawLow = candle.l ?? Math.min(open, close);
    const low = r2(Math.max(minBase, Math.min(rawLow, open, close)));
    candle.o = open;
    candle.c = close;
    candle.h = Math.max(high, low);
    candle.l = Math.min(low, candle.h);
    candle.inflow = inflow;
    candle.outflow = outflow;
    prevClose = candle.c;
  }
  const last = out[out.length - 1];
  if (Number.isFinite(target) && target > 0) {
    const finalClose = r2(Math.max(minBase, target));
    last.c = finalClose;
    last.h = r2(Math.max(last.h, last.o, last.c));
    last.l = r2(Math.max(minBase, Math.min(last.l, last.o, last.c)));
  }
  return out;
}

export function withActiveBalance(
  payload: VaultPayload,
  current: number,
  initial?: number,
  floor?: number,
): VaultPayload {
  const original = initial ?? payload.summary.initialCapital;
  const base = r2(floor ?? payload.summary.vaultFloor ?? original);
  const target = r2(current);
  const candles = reconcileCandles(payload.candles, target, original, base);
  return {
    ...payload,
    candles,
    summary: summarizeCandles(candles, target, original, base),
  };
}

export function buildTimeCandles(
  events: readonly VaultBalanceEvent[],
  size: number,
  span: number,
  now: number,
  initial: number,
  current = initial,
  floor = initial,
): VaultCandle[] {
  const startBucket = Math.floor((now - span) / size);
  const endBucket = Math.floor(now / size);
  let carry = initial;
  let p = 0;
  while (p < events.length && events[p].ts < startBucket * size) {
    carry = events[p].balanceAfter;
    p++;
  }

  const out: VaultCandle[] = [];
  for (let b = startBucket; b <= endBucket; b++) {
    const bs = b * size;
    const be = bs + size;
    const open = carry;
    let high = open;
    let low = open;
    let close = open;
    let volume = 0;
    let fees = 0;
    let inflow = 0;
    let outflow = 0;
    let n = 0;
    while (p < events.length && events[p].ts < be) {
      const event = events[p++];
      const beforeEvent = event.balanceAfter - event.delta;
      high = Math.max(high, beforeEvent, event.balanceAfter);
      low = Math.min(low, beforeEvent, event.balanceAfter);
      close = event.balanceAfter;
      volume += Math.abs(event.delta);
      if (event.delta > 0) {
        fees += event.delta;
        inflow += event.delta;
      } else if (event.delta < 0) {
        outflow += -event.delta;
      }
      n++;
    }
    if (n > 0) carry = close;
    out.push({
      t: bs,
      o: r2(open),
      h: r2(Math.max(high, open, close)),
      l: r2(Math.min(low, open, close)),
      c: r2(close),
      volume: r2(volume),
      fees: r2(fees),
      n,
      inflow: r2(inflow),
      outflow: r2(outflow),
    });
  }
  const effectiveCurrent = events.length ? out[out.length - 1]?.c ?? current : current;
  return reconcileCandles(out, effectiveCurrent, initial, floor);
}

export function buildRoundCandles(
  events: readonly VaultBalanceEvent[],
  limit = 60,
  initial = events[0] ? events[0].balanceAfter - events[0].delta : 0,
  current = initial,
  floor = initial,
): VaultCandle[] {
  const out: VaultCandle[] = [];
  let cur: VaultCandle | null = null;
  if (!events.length) {
    return reconcileCandles(
      [
        {
          t: 0,
          o: initial,
          h: Math.max(initial, current),
          l: Math.min(initial, current),
          c: current,
          volume: 0,
          fees: 0,
          n: 0,
          inflow: 0,
          outflow: 0,
        },
      ],
      current,
      initial,
      floor,
    );
  }
  for (const event of events) {
    const before = event.balanceAfter - event.delta;
    if (!cur) {
      cur = {
        t: event.ts,
        o: r2(before),
        h: r2(before),
        l: r2(before),
        c: r2(before),
        volume: 0,
        fees: 0,
        n: 0,
        inflow: 0,
        outflow: 0,
      };
    }
    cur.t = event.ts;
    cur.h = r2(Math.max(cur.h, before, event.balanceAfter));
    cur.l = r2(Math.min(cur.l, before, event.balanceAfter));
    cur.c = r2(event.balanceAfter);
    cur.n += 1;
    cur.volume = r2(cur.volume + Math.abs(event.delta));
    if (event.delta > 0) {
      cur.fees = r2(cur.fees + event.delta);
      cur.inflow = r2((cur.inflow ?? 0) + event.delta);
    } else if (event.delta < 0) {
      cur.outflow = r2((cur.outflow ?? 0) + -event.delta);
    }
    if (event.roundBoundary) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  const sliced = out.slice(-limit);
  const effectiveCurrent = sliced[sliced.length - 1]?.c ?? current;
  return reconcileCandles(sliced, effectiveCurrent, initial, floor);
}

export function buildCandles(
  events: readonly VaultBalanceEvent[],
  tf: VaultTf,
  now: number,
  initial: number,
  roundLimit = 60,
  current = initial,
  floor = initial,
): VaultCandle[] {
  const windowSpan = Math.max(FIVE_MIN * 12, Math.min(FIVE_MIN * 60, roundLimit * FIVE_MIN));
  return buildTimeCandles(events, FIVE_MIN, windowSpan, now, initial, current, floor);
}

export function summarizeCandles(
  candles: readonly VaultCandle[],
  current: number,
  initial: number,
  floor = initial,
): VaultSummary {
  const base = r2(floor);
  const anchored = r2(current);
  const first = r2(Math.min(initial, candles[0]?.o ?? initial));
  const change = r2(anchored - first);
  const lows = candles.map((c) => c.l);
  const highs = candles.map((c) => c.h);
  return {
    current: anchored,
    change,
    changePct: first ? r2((change / first) * 100) : 0,
    high: highs.length ? r2(Math.max(...highs, anchored)) : anchored,
    low: lows.length ? r2(Math.min(...lows, anchored)) : anchored,
    volume: r2(candles.reduce((sum, c) => sum + c.volume, 0)),
    fees: r2(candles.reduce((sum, c) => sum + c.fees, 0)),
    count: candles.length,
    initialCapital: r2(initial),
    vaultFloor: base,
  };
}