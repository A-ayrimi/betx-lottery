import Decimal from "decimal.js";

export const VAULT_USD_STEP = new Decimal("0.10");

export interface VaultChartCandle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  volume: number;
  fees?: number;
  n?: number;
  inflow?: number;
  outflow?: number;
}

export interface NormalizedVaultCandle extends VaultChartCandle {
  o: number;
  h: number;
  l: number;
  c: number;
  volume: number;
  fees: number;
  n: number;
}

export interface VaultPriceRange {
  lo: number;
  hi: number;
  step: number;
}

function d(value: number | string | Decimal) {
  const out = new Decimal(value ?? 0);
  return out.isFinite() ? out : new Decimal(0);
}

function toNum(value: Decimal) {
  const n = value.toNumber();
  return Number.isFinite(n) ? n : 0;
}

export function quantizeVaultUsd(value: number | string | Decimal, step = VAULT_USD_STEP) {
  const s = d(step);
  if (s.lte(0)) return toNum(d(value));
  return toNum(d(value).div(s).round().mul(s));
}

export function formatVaultUsd(value: number | string, _locale = "en") {
  const amount = toNum(d(value));
  const abs = Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return Object.is(amount, -0) || amount < 0 ? `-$${abs}` : `$${abs}`;
}

export function formatVaultMoney(value: number | string, _locale = "en") {
  const amount = toNum(d(value));
  const abs = Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return Object.is(amount, -0) || amount < 0 ? `-${abs}` : abs;
}

export function normalizeVaultCandle<T extends VaultChartCandle>(candle: T): T & NormalizedVaultCandle {
  const o = d(candle.o);
  const c = d(candle.c);
  const h = Decimal.max(d(candle.h), o, c);
  const l = Decimal.min(d(candle.l), o, c);
  return {
    ...candle,
    t: Number(candle.t),
    o: toNum(o),
    h: toNum(h),
    l: toNum(l),
    c: toNum(c),
    volume: toNum(Decimal.max(0, d(candle.volume))),
    fees: toNum(Decimal.max(0, d(candle.fees ?? 0))),
    n: Math.max(0, Math.round(Number(candle.n ?? 0))),
  };
}

export function normalizeVaultCandles<T extends VaultChartCandle>(candles: readonly T[]) {
  return candles.map((candle) => normalizeVaultCandle(candle));
}

export function vaultPriceRange(
  candles: readonly VaultChartCandle[],
  anchors: readonly number[] = [],
  step = VAULT_USD_STEP,
): VaultPriceRange {
  const s = Decimal.max(VAULT_USD_STEP, d(step));
  let lo = new Decimal(Infinity);
  let hi = new Decimal(-Infinity);

  for (const candle of candles) {
    const n = normalizeVaultCandle(candle);
    const anyCandle = candle as unknown as { displayL?: number; displayH?: number };
    const cLow =
      anyCandle.displayL !== undefined && Number.isFinite(anyCandle.displayL)
        ? d(anyCandle.displayL)
        : d(n.l);
    const cHigh =
      anyCandle.displayH !== undefined && Number.isFinite(anyCandle.displayH)
        ? d(anyCandle.displayH)
        : d(n.h);
    lo = Decimal.min(lo, d(n.l), cLow);
    hi = Decimal.max(hi, d(n.h), cHigh);
  }

  for (const anchor of anchors) {
    const a = d(anchor);
    if (!a.isFinite()) continue;
    lo = Decimal.min(lo, a);
    hi = Decimal.max(hi, a);
  }

  if (!lo.isFinite() || !hi.isFinite()) {
    lo = new Decimal(0);
    hi = s.mul(12);
  }
  if (hi.lte(lo)) hi = lo.add(s.mul(10));

  const span = hi.minus(lo);
  const minSpan = Decimal.max(s.mul(12), new Decimal("1.00"));
  const paddedSpan = Decimal.max(span.mul(new Decimal("1.25")), s.mul(6));
  const targetSpan = Decimal.max(paddedSpan, minSpan);
  const mid = lo.add(hi).div(2);

  let outLo = mid.minus(targetSpan.div(2));
  let outHi = mid.plus(targetSpan.div(2));

  if (outLo.lt(0) && lo.gte(0)) {
    outHi = outHi.minus(outLo);
    outLo = new Decimal(0);
  }

  outLo = outLo.div(s).floor().mul(s);
  outHi = outHi.div(s).ceil().mul(s);
  if (outHi.lte(outLo)) outHi = outLo.add(s.mul(4));

  return { lo: toNum(outLo), hi: toNum(outHi), step: toNum(s) };
}

export function vaultDisplayCandle<T extends VaultChartCandle>(candle: T, step = VAULT_USD_STEP) {
  const n = normalizeVaultCandle(candle);
  const s = Decimal.max(new Decimal("0.01"), d(step));
  const minSpread = s.mul(0.5);
  const o = d(n.o);
  const c = d(n.c);
  let h = d(n.h);
  let l = d(n.l);

  if (h.minus(l).lt(minSpread)) {
    const mid = o.plus(c).div(2);
    h = Decimal.max(o, c, mid.plus(minSpread.div(2)));
    l = Decimal.min(o, c, mid.minus(minSpread.div(2)));
  }

  return {
    ...n,
    displayO: toNum(o),
    displayH: toNum(h),
    displayL: toNum(l),
    displayC: toNum(c),
  };
}

export function buildVaultMovingAverage(candles: readonly VaultChartCandle[], window = 7) {
  const out: (number | null)[] = [];
  let sum = new Decimal(0);
  for (let i = 0; i < candles.length; i++) {
    sum = sum.add(d(candles[i].c));
    if (i >= window) sum = sum.minus(d(candles[i - window].c));
    out.push(i >= window - 1 ? toNum(sum.div(window)) : null);
  }
  return out;
}

export function formatVaultAxisUsd(value: number, step = VAULT_USD_STEP) {
  return formatVaultUsd(quantizeVaultUsd(value, step), "en");
}

export function isNearFlatVaultSeries(candles: readonly VaultChartCandle[], step = VAULT_USD_STEP) {
  const normalized = normalizeVaultCandles(candles);
  if (normalized.length === 0) return true;
  let lo = new Decimal(Infinity);
  let hi = new Decimal(-Infinity);
  for (const candle of normalized) {
    lo = Decimal.min(lo, d(candle.l));
    hi = Decimal.max(hi, d(candle.h));
  }
  if (!lo.isFinite() || !hi.isFinite()) return true;
  return hi.minus(lo).lte(Decimal.max(d(step).mul(2), new Decimal("0.20")));
}

/**
 * در حالت نمایشی، تنها زمانی کاهش/کندل قرمز می‌سازد که خروج واقعی (`outflow > 0`) ثبت شده باشد.
 * در صورت نبود خروجی واقعی، هیچ نوسانِ کاهشیِ ساختگی ایجاد نمی‌کند تا رشد واقعی صندوق حفظ شود.
 */
export function applyVaultDemoDisplayVariance<T extends VaultChartCandle>(
  candles: readonly T[],
  opts: { floor?: number; step?: number | string | Decimal; demo?: boolean } = {},
): Array<
  T &
    NormalizedVaultCandle & {
      displayO: number;
      displayH: number;
      displayL: number;
      displayC: number;
      demoDisplay: boolean;
    }
> {
  const step = Decimal.max(VAULT_USD_STEP, d(opts.step ?? VAULT_USD_STEP));
  const hasFloor = opts.floor !== undefined && Number.isFinite(Number(opts.floor));
  const floor = hasFloor ? d(opts.floor as number) : null;
  const normalized = normalizeVaultCandles(candles);
  const flat = Boolean(opts.demo) && isNearFlatVaultSeries(normalized, step);

  return normalized.map((candle) => {
    const o = d(candle.o);
    const c = d(candle.c);
    const outflow = d(candle.outflow ?? 0);
    const hasRealOutflow = outflow.gt(0);

    const minBound = floor ? Decimal.max(new Decimal(0), floor) : new Decimal(0);
    const safeOpen = Decimal.max(minBound, o);
    let safeClose = hasRealOutflow ? Decimal.max(minBound, c) : Decimal.max(safeOpen, c);
    if (!hasRealOutflow && safeClose.lt(safeOpen)) {
      safeClose = safeOpen;
    }

    const safeHigh = Decimal.max(d(candle.h), safeOpen, safeClose);
    const safeLow = hasRealOutflow
      ? Decimal.max(minBound, Decimal.min(d(candle.l), safeOpen, safeClose))
      : Decimal.max(minBound, Decimal.min(safeOpen, safeClose));

    const q = (v: Decimal) => toNum(v.toDecimalPlaces(2));
    return {
      ...candle,
      o: toNum(safeOpen),
      c: toNum(safeClose),
      h: toNum(safeHigh),
      l: toNum(safeLow),
      displayO: q(safeOpen),
      displayH: q(safeHigh),
      displayL: q(safeLow),
      displayC: q(safeClose),
      demoDisplay: flat,
    };
  });
}