"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type CandlestickData,
  type HistogramData,
  type LineData,
  type UTCTimestamp,
} from "lightweight-charts";
import { LTR_ISOLATE } from "@/lib/format";
import {
  VAULT_USD_STEP,
  buildVaultMovingAverage,
  formatVaultAxisUsd,
  formatVaultMoney,
  formatVaultUsd,
  normalizeVaultCandles,
  quantizeVaultUsd,
  vaultPriceRange,
} from "@/lib/vaultChartSeries";

type Tf = "5m";

type Candle = {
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
};

type AggregatedCandle = {
  time: UTCTimestamp;
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  volume: number;
  fees: number;
  n: number;
  inflow: number;
  outflow: number;
};

const MA_WINDOW = 7;
const C_UP = "#35ffb0";
const C_DOWN = "#f87171";
const C_MA = "#e9c46a";
const C_FLOOR = "#e9c46a";
const C_GRID = "rgba(143,168,160,0.12)";
const C_AXIS = "#8fa8a0";

function aggregateCandles(candles: readonly Candle[]): AggregatedCandle[] {
  const byTime = new Map<number, AggregatedCandle>();
  const ordered = normalizeVaultCandles([...candles].sort((a, b) => a.t - b.t));
  for (const candle of ordered) {
    const seconds = Math.max(1, Math.floor(candle.t / 1000));
    const current = byTime.get(seconds);
    if (!current) {
      byTime.set(seconds, {
        time: seconds as UTCTimestamp,
        t: candle.t,
        o: candle.o,
        h: candle.h,
        l: candle.l,
        c: candle.c,
        volume: candle.volume,
        fees: candle.fees ?? 0,
        n: candle.n ?? 0,
        inflow: candle.inflow ?? 0,
        outflow: candle.outflow ?? 0,
      });
      continue;
    }
    current.h = Math.max(current.h, candle.h);
    current.l = Math.min(current.l, candle.l);
    current.c = candle.c;
    current.volume = quantizeVaultUsd(current.volume + candle.volume, VAULT_USD_STEP);
    current.fees = quantizeVaultUsd((current.fees ?? 0) + (candle.fees ?? 0), VAULT_USD_STEP);
    current.n = (current.n ?? 0) + (candle.n ?? 0);
    current.inflow = quantizeVaultUsd((current.inflow ?? 0) + (candle.inflow ?? 0), VAULT_USD_STEP);
    current.outflow = quantizeVaultUsd((current.outflow ?? 0) + (candle.outflow ?? 0), VAULT_USD_STEP);
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export function LightweightVaultCandles({
  candles,
  tf,
  showMa,
  showVol,
  vaultFloor,
  currentBalance,
  demo,
}: {
  candles: Candle[];
  tf: Tf;
  showMa: boolean;
  showVol: boolean;
  vaultFloor: number;
  currentBalance: number;
  demo: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const series = useMemo(() => aggregateCandles(candles), [candles]);

  const bars = useMemo<CandlestickData<UTCTimestamp>[]>(
    () =>
      series.map((candle) => ({
        time: candle.time,
        open: candle.o,
        high: candle.h,
        low: candle.l,
        close: candle.c,
      })),
    [series],
  );

  const volumes = useMemo<HistogramData<UTCTimestamp>[]>(
    () =>
      series.map((candle) => ({
        time: candle.time,
        value: candle.volume,
        color: candle.c >= candle.o ? "rgba(53,255,176,0.28)" : "rgba(248,113,113,0.28)",
      })),
    [series],
  );

  const movingAverage = useMemo<LineData<UTCTimestamp>[]>(() => {
    if (!showMa || series.length < MA_WINDOW) return [];
    const ma = buildVaultMovingAverage(series, MA_WINDOW);
    return series.flatMap((candle, index) => {
      const value = ma[index];
      return value === null ? [] : [{ time: candle.time, value }];
    });
  }, [series, showMa]);

  const totals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    let events = 0;
    for (const c of series) {
      inflow = quantizeVaultUsd(inflow + (c.inflow ?? 0), VAULT_USD_STEP);
      outflow = quantizeVaultUsd(outflow + (c.outflow ?? 0), VAULT_USD_STEP);
      events += c.n ?? 0;
    }
    return { inflow, outflow, events };
  }, [series]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || bars.length === 0) return;

    const range = vaultPriceRange(series, [currentBalance, vaultFloor], VAULT_USD_STEP);
    const chart = createChart(host, {
      autoSize: true,
      layout: {
        background: { color: "#040a08" },
        textColor: C_AXIS,
        fontFamily: "var(--font-mono, ui-monospace, monospace)",
      },
      grid: {
        vertLines: { color: C_GRID },
        horzLines: { color: C_GRID },
      },
      rightPriceScale: {
        borderColor: C_GRID,
        autoScale: false,
      },
      timeScale: {
        borderColor: C_GRID,
        timeVisible: true,
        secondsVisible: false,
      },
      localization: {
        priceFormatter: (price: number) => formatVaultUsd(price, "en"),
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: C_UP,
      downColor: C_DOWN,
      borderUpColor: C_UP,
      borderDownColor: C_DOWN,
      wickUpColor: C_UP,
      wickDownColor: C_DOWN,
      priceFormat: {
        type: "custom" as const,
        formatter: (price: number) => formatVaultUsd(price, "en"),
        tickmarksFormatter: (prices: number[]) =>
          prices.map((price) => formatVaultAxisUsd(price, VAULT_USD_STEP)),
        minMove: 0.01,
      },
    });
    candleSeries.setData(bars);
    candleSeries.priceScale().setVisibleRange({ from: range.lo, to: range.hi });

    candleSeries.createPriceLine({
      price: currentBalance,
      color: C_UP,
      lineWidth: 1,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: true,
      title: "BAL",
    });

    candleSeries.createPriceLine({
      price: vaultFloor,
      color: C_FLOOR,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "FLOOR",
    });

    if (showVol) {
      const volumeSeries = chart.addSeries(HistogramSeries, {
        priceScaleId: "volume",
        priceFormat: {
          type: "custom" as const,
          formatter: (price: number) => formatVaultMoney(price, "en"),
          minMove: 0.01,
        },
      });
      chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      volumeSeries.setData(volumes);
    }

    if (movingAverage.length) {
      const maSeries = chart.addSeries(LineSeries, {
        color: C_MA,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      maSeries.setData(movingAverage);
    }

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [bars, volumes, movingAverage, currentBalance, vaultFloor, showVol, tf, series]);

  return (
    <div dir="ltr" style={LTR_ISOLATE} className="flex h-full w-full flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs font-mono tabular-nums text-[#8fa8a0]">
        <div className="flex flex-wrap items-center gap-3">
          <span>BAL: <strong className="text-[#35ffb0]">{formatVaultUsd(currentBalance, "en")}</strong></span>
          <span>FLOOR: <strong className="text-[#e9c46a]">{formatVaultUsd(vaultFloor, "en")}</strong></span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span>IN: <strong className="text-[#35ffb0]">+{formatVaultUsd(totals.inflow, "en")}</strong></span>
          <span>OUT: <strong className="text-[#f87171]">-{formatVaultUsd(totals.outflow, "en")}</strong></span>
          <span>EVENTS: <strong className="text-white">{totals.events}</strong></span>
        </div>
      </div>
      <div
        ref={hostRef}
        role="img"
        aria-label={`vault-candlestick-${tf}${demo ? "-demo-display" : ""}`}
        data-testid="lightweight-vault-chart"
        className="min-h-0 flex-1 w-full"
      />
    </div>
  );
}