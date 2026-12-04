"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useI18n } from "@/i18n/client";
import { intlTags } from "@/i18n/config";
import { clampBarView, panBarView, resizeBarView, wheelBars, zoomBarView } from "@/lib/chartViewport";
import { withActiveBalance } from "@/lib/candleSeries";
import { USD_LTR_PROPS } from "@/lib/format";
import {
  VAULT_USD_STEP,
  buildVaultMovingAverage,
  formatVaultAxisUsd,
  formatVaultUsd,
  normalizeVaultCandles,
  vaultPriceRange,
} from "@/lib/vaultChartSeries";
import { previewInitialCapital, previewVaultPayload } from "@/lib/previewCandles";
import { OnchainTreasury } from "./OnchainTreasury";
import { LightweightVaultCandles } from "./LightweightVaultCandles";
import { useApp } from "./AppProvider";

/* ------------------------------------------------------------------ types */

type Tf = "5m";

interface Candle {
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

interface Summary {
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

interface Payload {
  ok: true;
  tf: Tf;
  candles: Candle[];
  summary: Summary;
  updatedAt: string;
}

const TFS: Tf[] = ["5m"];
const C_UP = "#35ffb0";
const C_DOWN = "#f87171";
const C_FLAT = "#8fa8a0";
const C_MA = "#e9c46a";
const C_FEES = "rgba(233,196,106,0.32)";
const MA_WINDOW = 7;
const SCRUB_H = 6;
const HANDLE_HIT = 10;
const ISOLATE = { unicodeBidi: "isolate" } as const;

type DragState = {
  mode: "plot" | "price" | "time" | "time-start" | "time-end";
  x: number;
  y: number;
  offset: number;
  count: number;
  lo: number;
  hi: number;
  scale: boolean;
  trackW: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function signedMoney(value: number) {
  return `${value >= 0 ? "+" : "-"}${formatVaultUsd(Math.abs(value), "en")}`;
}

function signedPercent(value: number) {
  const formatted = new Intl.NumberFormat("en-US", {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value) / 100);
  return `${value >= 0 ? "+" : "-"}${formatted}`;
}

/* --------------------------------------------------------------- helpers */

function useBox() {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!node) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) setBox({ w: Math.floor(r.width), h: Math.floor(r.height) });
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [node]);
  return { setNode, w: box.w, h: box.h };
}

function downloadCsv(candles: Candle[], tf: Tf) {
  const header = "timestamp,open,high,low,close,volume,fees,events";
  const rows = candles.map((c) =>
    [new Date(c.t).toISOString(), c.o, c.h, c.l, c.c, c.volume, c.fees, c.n].join(","),
  );
  const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `betx-vault-${tf}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ----------------------------------------------------------------- chart */

function CandleChart({
  candles,
  tf,
  tag,
  showMa,
  showVol,
  label,
  labels,
  currentBalance,
  initialCapital,
}: {
  candles: Candle[];
  tf: Tf;
  tag: string;
  showMa: boolean;
  showVol: boolean;
  label: string;
  labels: { open: string; high: string; low: string; close: string; volume: string; fees: string; reset: string; history: string };
  currentBalance: number;
  initialCapital: number;
}) {
  const { setNode, w, h } = useBox();
  const clipId = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [view, setView] = useState<{ offset: number; count: number } | null>(null);
  const [priceView, setPriceView] = useState<{ lo: number; hi: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const n = candles.length;

  const padL = w < 460 ? 58 : 70;
  const padR = 70;
  const padT = 44;
  const padB = 46;
  const plotW = Math.max(20, w - padL - padR);
  const plotH = Math.max(20, h - padT - padB);
  const volH = showVol ? Math.round(plotH * 0.2) : 0;
  const priceH = Math.max(20, plotH - volH - (showVol ? 10 : 0));
  const timeY = padT + plotH;
  const scrubY = h - 14;
  const labelY = h - 26;

  const barView = clampBarView(view ?? { offset: 0, count: n }, Math.max(1, n));
  const visible = Math.min(n, barView.count);
  const maxOffset = Math.max(0, n - visible);
  const offset = clamp(barView.offset, 0, maxOffset);
  const firstVisible = Math.floor(offset);
  const lastVisible = Math.min(n - 1, Math.ceil(offset + visible));
  const step = plotW / Math.max(1, visible + 1);
  const bodyW = Math.max(4, Math.min(18, step * 0.72));
  const normalizedCandles = useMemo(() => normalizeVaultCandles(candles), [candles]);
  const visibleCandles = normalizedCandles.slice(firstVisible, lastVisible + 1);

  const autoRange = useMemo(() => {
    const anchors = [currentBalance, initialCapital].filter((value) => Number.isFinite(value));
    return vaultPriceRange(visibleCandles, anchors, VAULT_USD_STEP);
  }, [visibleCandles, currentBalance, initialCapital]);
  const range = priceView ?? autoRange;
  const maxVolume = Math.max(0.01, ...visibleCandles.map((c) => c.volume));

  const ma = useMemo(() => buildVaultMovingAverage(normalizedCandles, MA_WINDOW), [normalizedCandles]);

  const fmt = useMemo(
    () =>
      new Intl.DateTimeFormat(
        tag,
        tf === "5m"
          ? { hour: "2-digit", minute: "2-digit" }
          : tf === "round"
            ? { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }
            : { month: "short", day: "numeric" },
      ),
    [tag, tf],
  );

  const yOf = (v: number) => padT + (1 - (v - range.lo) / (range.hi - range.lo)) * priceH;
  const xOf = (i: number) => padL + (i - offset + 1) * step;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !n) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? priceH : 1;
      const deltaY = e.deltaY * modeScale;
      const deltaX = e.deltaX * modeScale;
      const span = range.hi - range.lo;
      if ((x < padL || x > w - padR) && y <= timeY) {
        const ratio = clamp((y - padT) / Math.max(1, priceH), 0, 1);
        if (e.shiftKey || e.altKey) {
          const shift = (deltaY / Math.max(1, priceH)) * span;
          setPriceView({ lo: range.lo + shift, hi: range.hi + shift });
          return;
        }
        const factor = clamp(Math.exp(deltaY / 280), 0.72, 1.38);
        const nextSpan = Math.max(0.05, span * factor);
        const lo = range.lo + ratio * span - ratio * nextSpan;
        setPriceView({ lo, hi: lo + nextSpan });
        return;
      }
      const horizontalBars = wheelBars(deltaX, deltaY, e.shiftKey, plotW);
      if (horizontalBars !== 0 && !e.altKey) {
        setView(panBarView({ offset, count: visible }, n, horizontalBars));
        return;
      }
      const ratio = clamp((x - padL) / Math.max(20, plotW), 0, 1);
      setView(zoomBarView({ offset, count: visible }, n, deltaY, ratio));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [n, w, timeY, offset, visible, padL, padT, plotW, priceH, range.hi, range.lo]);

  const priceTicks = [0, 1, 2, 3, 4].map((k) => {
    const raw = range.lo + ((range.hi - range.lo) * k) / 4;
    const v = k === 0 ? range.lo : k === 4 ? range.hi : raw;
    return { v, y: yOf(v) };
  });
  const timeIdx = Array.from(
    new Set([0, 1, 2, 3, 4].map((k) => Math.round(firstVisible + (k * (lastVisible - firstVisible)) / 4))),
  );

  const maPoints = ma
    .map((v, i) =>
      v !== null && i >= firstVisible - 1 && i <= lastVisible + 1 ? `${xOf(i)},${yOf(v)}` : null,
    )
    .filter((p): p is string => p !== null)
    .join(" ");

  const updateHover = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!n) return;
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round((e.clientX - r.left - padL) / step + offset - 1);
    setHover(clamp(i, 0, n - 1));
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!n) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const priceAxis = (x < padL || x > w - padR) && y <= timeY;
    const timeAxis = y >= timeY && x >= padL && x <= w - padR;
    const mode = priceAxis ? "price" : timeAxis ? "time" : "plot";
    let startOffset = offset;
    let dragMode: DragState["mode"] = mode;

    if (timeAxis) {
      const winX = padL + (offset / n) * plotW;
      const winW = Math.max(6, (visible / n) * plotW);
      if (Math.abs(x - winX) <= HANDLE_HIT) dragMode = "time-start";
      else if (Math.abs(x - (winX + winW)) <= HANDLE_HIT) dragMode = "time-end";
      else {
        startOffset = clamp(Math.round(((x - padL) / plotW) * n - visible / 2), 0, maxOffset);
        setView({ offset: startOffset, count: visible });
      }
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode: dragMode,
      x: e.clientX,
      y: e.clientY,
      offset: startOffset,
      count: visible,
      lo: range.lo,
      hi: range.hi,
      scale: e.shiftKey,
      trackW: plotW,
    };
    setDragging(true);
    if (mode === "plot") updateHover(e);
    else setHover(null);
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      updateHover(e);
      return;
    }
    if (drag.mode.startsWith("time")) {
      const dxBars = ((e.clientX - drag.x) / Math.max(1, drag.trackW)) * n;
      const startView = { offset: drag.offset, count: drag.count };
      if (drag.mode === "time-start") setView(resizeBarView(startView, n, "time-start", dxBars));
      else if (drag.mode === "time-end") setView(resizeBarView(startView, n, "time-end", dxBars));
      else setView(panBarView(startView, n, dxBars));
      return;
    }
    const span = drag.hi - drag.lo;
    if (drag.scale) {
      const r = e.currentTarget.getBoundingClientRect();
      const ratio = clamp((e.clientY - r.top - padT) / Math.max(1, priceH), 0, 1);
      const nextSpan = clamp(span * Math.exp((e.clientY - drag.y) / 100), 0.05, span * 4);
      const anchor = drag.lo + ratio * span;
      setPriceView({ lo: anchor - ratio * nextSpan, hi: anchor + (1 - ratio) * nextSpan });
      return;
    }
    if (drag.mode === "plot") {
      updateHover(e);
      const pxPerBar = plotW / Math.max(1, drag.count + 1);
      setView(panBarView({ offset: drag.offset, count: drag.count }, n, -(e.clientX - drag.x) / pxPerBar));
      return;
    }
    const delta = ((e.clientY - drag.y) / Math.max(1, priceH)) * span;
    setPriceView({ lo: drag.lo + delta, hi: drag.hi + delta });
  };

  const endDrag = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const onKey = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    if (!n) return;
    const stepBars = Math.max(1, Math.round(visible / 10));
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const dir = e.key === "ArrowLeft" ? -1 : 1;
      const previous = hover ?? n - 1;
      const next = clamp(previous + dir, 0, n - 1);
      setHover(next);
      if (e.shiftKey) {
        setView(panBarView({ offset, count: visible }, n, dir * stepBars));
      } else if (next < offset) {
        setView(panBarView({ offset, count: visible }, n, next - offset));
      } else if (next >= offset + visible) {
        setView(panBarView({ offset, count: visible }, n, next - (offset + visible - 1)));
      }
    }
    if (e.key === "Home") {
      e.preventDefault();
      setView({ offset: 0, count: visible });
      setPriceView(null);
    }
    if (e.key === "End") {
      e.preventDefault();
      setView({ offset: maxOffset, count: visible });
      setPriceView(null);
    }
    if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      setView(zoomBarView({ offset, count: visible }, n, e.key === "PageUp" ? -160 : 160, 0.5));
    }
  };

  const hoverIdx = hover === null ? null : clamp(hover, firstVisible, lastVisible);
  const hc = hoverIdx !== null ? normalizedCandles[hoverIdx] : null;
  const hx = hoverIdx !== null ? xOf(hoverIdx) : 0;
  const tipLeft = clamp(hx > w / 2 ? hx - 214 : hx + 16, 4, Math.max(4, w - 208));
  const markerY = Number.isFinite(currentBalance)
    ? clamp(yOf(currentBalance), padT + 9, padT + priceH - 9)
    : 0;
  const floorY = Number.isFinite(initialCapital)
    ? clamp(yOf(initialCapital), padT + 9, padT + priceH - 9)
    : 0;
  const winX = padL + (offset / Math.max(1, n)) * plotW;
  const winW = Math.max(6, (visible / Math.max(1, n)) * plotW);

  const onScrubKey = (e: ReactKeyboardEvent<SVGRectElement>) => {
    if (!n) return;
    const stepBars = Math.max(1, Math.round(visible / 10));
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      const dir = e.key === "ArrowRight" ? 1 : -1;
      setView(panBarView({ offset, count: visible }, n, dir * stepBars));
    }
    if (e.key === "Home") {
      e.preventDefault();
      e.stopPropagation();
      setView({ offset: 0, count: visible });
      setPriceView(null);
    }
    if (e.key === "End") {
      e.preventDefault();
      e.stopPropagation();
      setView({ offset: maxOffset, count: visible });
      setPriceView(null);
    }
    if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      e.stopPropagation();
      setView(zoomBarView({ offset, count: visible }, n, e.key === "PageUp" ? -160 : 160));
    }
  };

  return (
    <div ref={setNode} dir="ltr" style={ISOLATE} className="absolute inset-0 select-none overflow-hidden">
      <button
        type="button"
        onClick={() => {
          setView(null);
          setPriceView(null);
        }}
        aria-label={labels.reset}
        aria-keyshortcuts="Home"
        title={labels.reset}
        className="focus-ring absolute left-2 top-2 z-20 rounded-lg border border-rule bg-black/75 px-2 py-1 text-[10px] font-bold text-mint transition-colors hover:border-neon/40 hover:text-white"
      >
        <span dir="auto">{labels.reset}</span>
      </button>
      {w > 0 && h > 0 && n > 0 ? (
        <svg
          ref={svgRef}
          width={w}
          height={h}
          className="block touch-none outline-none focus-visible:ring-1 focus-visible:ring-neon/60"
          style={{ cursor: dragging ? "grabbing" : "crosshair" }}
          role="img"
          aria-label={label}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={() => {
            if (!dragRef.current) setHover(null);
          }}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
        >
          <defs>
            <clipPath id={`${clipId}-plot`}>
              <rect x={padL} y={padT} width={plotW} height={plotH} />
            </clipPath>
            <clipPath id={`${clipId}-price`}>
              <rect x={padL} y={padT} width={plotW} height={priceH} />
            </clipPath>
          </defs>
          <rect x={0} y={padT} width={padL} height={priceH} fill="transparent" style={{ cursor: "ns-resize" }} />
          <rect x={w - padR} y={padT} width={padR} height={priceH} fill="transparent" style={{ cursor: "ns-resize" }} />
          <rect x={padL} y={timeY} width={plotW} height={padB} fill="transparent" style={{ cursor: "ew-resize" }} />
          {priceTicks.map((t, k) => (
            <g key={`p${k}`}>
              <line x1={padL} x2={w - padR} y1={t.y} y2={t.y} stroke="rgba(143,168,160,0.12)" strokeWidth={1} />
              <text x={padL - 8} y={t.y + 4} textAnchor="end" fontSize={11} fill={C_FLAT} fontFamily="var(--font-grotesk), ui-monospace, monospace">
                {formatVaultAxisUsd(t.v, VAULT_USD_STEP)}
              </text>
            </g>
          ))}
          <g clipPath={`url(#${clipId}-plot)`}>
            {showVol
              ? candles.map((c, i) => {
                  if (i < firstVisible - 1 || i > lastVisible + 1) return null;
                  const vh = (c.volume / maxVolume) * (volH - 2);
                  return (
                    <rect
                      key={`v${c.t}-${i}`}
                      x={xOf(i) - bodyW / 2}
                      y={padT + plotH - vh}
                      width={bodyW}
                      height={Math.max(0, vh)}
                      fill={C_FEES}
                    />
                  );
                })
              : null}
            {showMa && maPoints ? (
              <polyline points={maPoints} fill="none" stroke={C_MA} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
            ) : null}
            {normalizedCandles.map((c, i) => {
              if (i < firstVisible - 1 || i > lastVisible + 1) return null;
              const color = c.c > c.o ? C_UP : c.c < c.o ? C_DOWN : C_FLAT;
              const yO = yOf(c.o);
              const yC = yOf(c.c);
              const top = Math.min(yO, yC);
              const bh = Math.max(3, Math.abs(yO - yC));
              const x = xOf(i);
              return (
                <g key={`c${c.t}-${i}`}>
                  <line x1={x} x2={x} y1={yOf(c.h)} y2={yOf(c.l)} stroke={color} strokeWidth={2} strokeLinecap="round" />
                  <rect x={x - bodyW / 2} y={top} width={bodyW} height={bh} rx={1} fill={color} stroke={color} strokeWidth={1} fillOpacity={1} />
                </g>
              );
            })}
            {Number.isFinite(initialCapital) ? (
              <line x1={padL} x2={w - padR} y1={floorY} y2={floorY} stroke={C_MA} strokeOpacity={0.35} strokeDasharray="6 4" strokeWidth={1} />
            ) : null}
            {Number.isFinite(currentBalance) ? (
              <line x1={padL} x2={w - padR} y1={markerY} y2={markerY} stroke={C_UP} strokeOpacity={0.45} strokeDasharray="4 4" strokeWidth={1} />
            ) : null}
            {hc && hoverIdx !== null ? (
              <g pointerEvents="none">
                <line x1={hx} x2={hx} y1={padT} y2={padT + plotH} stroke="rgba(242,251,247,0.35)" strokeWidth={1} strokeDasharray="3 3" />
                <line x1={padL} x2={w - padR} y1={yOf(hc.c)} y2={yOf(hc.c)} stroke="rgba(242,251,247,0.25)" strokeWidth={1} strokeDasharray="3 3" />
                <circle cx={hx} cy={yOf(hc.c)} r={3.5} fill="#f2fbf7" />
              </g>
            ) : null}
          </g>
          {Number.isFinite(initialCapital) ? (
            <g pointerEvents="none">
              <rect x={w - padR + 4} y={floorY - 9} width={62} height={18} rx={5} fill="rgba(233,196,106,0.92)" />
              <text x={w - padR + 35} y={floorY + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#201600" fontFamily="var(--font-grotesk), ui-monospace, monospace">
                {formatVaultAxisUsd(initialCapital, VAULT_USD_STEP)}
              </text>
            </g>
          ) : null}
          {Number.isFinite(currentBalance) ? (
            <g pointerEvents="none">
              <rect x={w - padR + 4} y={markerY - 9} width={62} height={18} rx={5} fill={C_UP} />
              <text x={w - padR + 35} y={markerY + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#04150e" fontFamily="var(--font-grotesk), ui-monospace, monospace">
                {formatVaultAxisUsd(currentBalance, VAULT_USD_STEP)}
              </text>
            </g>
          ) : null}
          {timeIdx.map((i) => (
            <text key={`t${i}`} x={xOf(i)} y={labelY} textAnchor="middle" fontSize={11} fill={C_FLAT} fontFamily="var(--font-grotesk), ui-monospace, monospace" pointerEvents="none">
              {fmt.format(candles[i].t)}
            </text>
          ))}
          <g pointerEvents="none">
            <rect x={padL} y={scrubY} width={plotW} height={SCRUB_H} rx={SCRUB_H / 2} fill="rgba(143,168,160,0.22)" />
            <rect x={winX} y={scrubY} width={winW} height={SCRUB_H} rx={SCRUB_H / 2} fill="rgba(53,255,176,0.65)" />
            <rect x={winX - 2} y={scrubY - 3} width={4} height={SCRUB_H + 6} rx={2} fill={C_UP} />
            <rect x={winX + winW - 2} y={scrubY - 3} width={4} height={SCRUB_H + 6} rx={2} fill={C_UP} />
          </g>
          <rect
            x={padL}
            y={scrubY - HANDLE_HIT / 2}
            width={plotW}
            height={SCRUB_H + HANDLE_HIT}
            fill="transparent"
            style={{ cursor: "ew-resize" }}
            role="slider"
            tabIndex={0}
            aria-label={labels.history}
            aria-valuemin={0}
            aria-valuemax={Math.max(0, n - visible)}
            aria-valuenow={Math.round(offset)}
            onKeyDown={onScrubKey}
          />
        </svg>
      ) : null}
      {hc && hoverIdx !== null ? (
        <div
          className="pointer-events-none absolute top-2 z-20 w-[204px] rounded-xl border border-neon/25 bg-[#050b09]/95 p-3 text-[11px] shadow-2xl backdrop-blur"
          style={{ left: tipLeft }}
        >
          <p className="font-display text-[10px] tracking-[0.12em] text-mint">{fmt.format(hc.t)}</p>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
            <span className="text-mint">{labels.open}</span>
            <span className="text-end font-display tnum text-white" {...USD_LTR_PROPS}>{formatVaultUsd(hc.o, "en")}</span>
            <span className="text-mint">{labels.high}</span>
            <span className="text-end font-display tnum text-white" {...USD_LTR_PROPS}>{formatVaultUsd(hc.h, "en")}</span>
            <span className="text-mint">{labels.low}</span>
            <span className="text-end font-display tnum text-white" {...USD_LTR_PROPS}>{formatVaultUsd(hc.l, "en")}</span>
            <span className="text-mint">{labels.close}</span>
            <span className={`text-end font-display tnum font-bold ${hc.c >= hc.o ? "text-neon-2" : "text-red-300"}`} {...USD_LTR_PROPS}>
              {formatVaultUsd(hc.c, "en")}
            </span>
            <span className="text-mint">{labels.volume}</span>
            <span className="text-end font-display tnum text-white" {...USD_LTR_PROPS}>{formatVaultUsd(hc.volume, "en")}</span>
            <span className="text-mint">{labels.fees}</span>
            <span className="text-end font-display tnum text-foil" {...USD_LTR_PROPS}>+{formatVaultUsd(hc.fees, "en")}</span>
            <span className="text-mint">Inflow</span>
            <span className="text-end font-display tnum text-neon-2" {...USD_LTR_PROPS}>+{formatVaultUsd(hc.inflow ?? hc.fees, "en")}</span>
            <span className="text-mint">Outflow</span>
            <span className="text-end font-display tnum text-red-300" {...USD_LTR_PROPS}>-{formatVaultUsd(hc.outflow ?? 0, "en")}</span>
            <span className="text-mint">Events</span>
            <span className="text-end font-display tnum text-white" {...USD_LTR_PROPS}>{hc.n > 0 ? String(hc.n) : "0 (Flat)"}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ ui */

function Stat({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" | "foil" }) {
  const color = tone === "up" ? "text-neon-2" : tone === "down" ? "text-red-300" : tone === "foil" ? "text-foil" : "text-white";
  return (
    <div className="bg-[#050b09] px-4 py-3">
      <p className="micro text-mint">{label}</p>
      <p {...USD_LTR_PROPS} className={`font-display tnum mt-1 text-start text-[15px] font-bold ${color}`}>
        {value}
      </p>
    </div>
  );
}

function IconExpand() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  );
}

function IconClose() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/* ------------------------------------------------------------ component */

export function VaultCandleChart({ includeOnchainTreasury = true }: { includeOnchainTreasury?: boolean } = {}) {
  const { state, demoEnabled, dataUnavailable, isPreview } = useApp();
  const { d, t, n, locale } = useI18n();
  const tag = intlTags[locale];
  const [tf, setTf] = useState<Tf>("5m");
  const [data, setData] = useState<Payload | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [showMa, setShowMa] = useState(true);
  const [showVol, setShowVol] = useState(true);
  const closeRef = useRef<HTMLButtonElement>(null);
  const previewChart = demoEnabled || isPreview;
  const activeBalance = state?.vault ? Number(state.vault.balance) : previewInitialCapital();
  const chartInitial = state?.vault ? Number(state.vault.initialCapital) : previewInitialCapital();
  const chartFloor = state?.vault
    ? Number(state.vault.vaultFloor ?? state.vault.initialCapital)
    : previewInitialCapital();

  useEffect(() => {
    if (previewChart) {
      const id = window.setTimeout(() => {
        setData(previewVaultPayload(tf, Date.now(), activeBalance, chartInitial, chartFloor));
        setFailed(false);
      }, 0);
      return () => window.clearTimeout(id);
    }
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(`/api/vault/candles?tf=${tf}`, { cache: "no-store" });
        const json = (await res.json()) as Payload;
        if (!alive) return;
        if (res.ok && json.ok && Array.isArray(json.candles) && json.summary) {
          setData(json);
          setFailed(false);
        } else {
          setData(null);
          setFailed(true);
        }
      } catch {
        if (alive) {
          setData(null);
          setFailed(true);
        }
      }
    };
    void load();
    const id = window.setInterval(load, 30_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [tf, previewChart, activeBalance, chartInitial, chartFloor]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  const ledgerVerified = state?.vault.ledgerStatus === "verified";
  const rawCurrent =
    (ledgerVerified || previewChart) &&
    data &&
    data.tf === tf &&
    data.ok &&
    data.candles.length > 0
      ? data
      : null;
  const current = useMemo(
    () => (rawCurrent ? withActiveBalance(rawCurrent, activeBalance, chartInitial, chartFloor) : null),
    [rawCurrent, activeBalance, chartInitial, chartFloor],
  );
  const sum = current?.summary ?? null;
  const up = (sum?.change ?? 0) >= 0;
  const deltaText = sum ? `${signedMoney(sum.change)} (${signedPercent(sum.changePct)})` : "";
  const updatedText = current
    ? new Intl.DateTimeFormat(tag, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(current.updatedAt))
    : "";

  const [nowTickMs, setNowTickMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNowTickMs(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  const fiveMinMs = 300_000;
  const fiveMinRemainingMs = nowTickMs === null ? null : fiveMinMs - (nowTickMs % fiveMinMs);
  const remSec = fiveMinRemainingMs === null ? null : Math.max(0, Math.floor(fiveMinRemainingMs / 1000));
  const mm = remSec === null ? null : String(Math.floor(remSec / 60)).padStart(2, "0");
  const ss = remSec === null ? null : String(remSec % 60).padStart(2, "0");
  const countdownText = mm === null || ss === null ? "--:--" : `${mm}:${ss}`;
  const activeBucketStartMs = nowTickMs === null ? null : nowTickMs - (nowTickMs % fiveMinMs);
  const activeBucketCandle =
    activeBucketStartMs === null
      ? null
      : current?.candles.find((c) => c.t === activeBucketStartMs) ??
        (current?.candles.length ? current.candles[current.candles.length - 1] : null);
  const activeBucketInflow = activeBucketCandle?.inflow ?? activeBucketCandle?.fees ?? 0;
  const activeBucketOutflow = activeBucketCandle?.outflow ?? 0;
  const tfLabel: Record<Tf, string> = { "5m": "5m" };
  const labels = {
    open: d.vaultChart.tOpen,
    high: d.vaultChart.tHigh,
    low: d.vaultChart.tLow,
    close: d.vaultChart.tClose,
    volume: d.vaultChart.tVolume,
    fees: d.vaultChart.tFees,
    reset: d.vaultChart.reset,
    history: d.vaultChart.history,
  };
  const chartLabel = `${d.vaultChart.title} · ${tfLabel[tf]}`;

  const fullscreenBody = current && current.candles.length ? (
    <LightweightVaultCandles
      key={`lightweight-${tf}`}
      candles={current.candles}
      tf={tf}
      showMa={showMa}
      showVol={showVol}
      vaultFloor={chartFloor}
      currentBalance={activeBalance}
      demo={previewChart}
    />
  ) : null;

  const body = (
    <>
      {current ? (
        current.candles.length ? (
          <CandleChart
            key={tf}
            candles={current.candles}
            tf={tf}
            tag={tag}
            showMa={showMa}
            showVol={showVol}
            label={chartLabel}
            labels={labels}
            currentBalance={activeBalance}
            initialCapital={chartFloor}
          />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-mint">{d.vaultChart.empty}</div>
        )
      ) : demoEnabled ? (
        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-mint">{d.vaultChart.demoHistoryUnavailable}</div>
      ) : dataUnavailable ? (
        <div role="alert" className="flex h-full items-center justify-center px-6 text-center text-sm text-mint">{d.errors.unavailable}</div>
      ) : state && !ledgerVerified ? (
        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-foil">{d.vaultChart.ledgerWarning}</div>
      ) : failed ? (
        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-mint">{d.vaultChart.failed}</div>
      ) : (
        <div className="flex h-full items-center justify-center text-sm text-mint">
          <span className="live-dot me-2 h-2 w-2 rounded-full bg-neon-2" />
          {d.vaultChart.loading}
        </div>
      )}
    </>
  );

  return (
    <section id="vault-chart" className="relative py-16 lg:py-20" aria-labelledby="vault-chart-title">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6">
        <div className="panel grain relative overflow-hidden rounded-[24px] p-5 sm:p-6">
          <div className="guilloche pointer-events-none absolute inset-0 opacity-50" />

          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-rule bg-white/[0.03] px-3 py-1 text-xs text-mint tabular-nums" dir="ltr" style={ISOLATE}>
              <span className="live-dot h-2 w-2 rounded-full bg-neon-2" />
              <span>5m</span>
              <span className="font-mono text-ink">{countdownText}</span>
              <span className="text-rule">|</span>
              <span className="font-mono text-neon-2" {...USD_LTR_PROPS}>+{formatVaultUsd(activeBucketInflow, "en")}</span>
              <span className="font-mono text-red-300" {...USD_LTR_PROPS}>-{formatVaultUsd(activeBucketOutflow, "en")}</span>
            </div>
            <div className="min-w-0">
              <p className={`micro flex flex-wrap items-center gap-2 ${previewChart ? "text-foil" : "text-neon-2"}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${previewChart ? "bg-foil" : "live-dot bg-neon-2"}`} />
                {previewChart ? d.vaultChart.kickerDemo : d.vaultChart.kicker}
                {previewChart ? (
                  <span className="inline-flex items-center rounded-full border border-foil/30 bg-foil/10 px-2 py-0.5 text-[9px] font-bold tracking-[0.08em] text-foil" dir="ltr">
                    DEMO DISPLAY ONLY
                  </span>
                ) : null}
                {Number.isFinite(chartFloor) ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-foil/35 bg-foil/10 px-2 py-0.5 text-[10px] font-bold text-foil" {...USD_LTR_PROPS}>
                    {formatVaultUsd(chartFloor, "en")} FLOOR
                  </span>
                ) : null}
              </p>
              <h2 id="vault-chart-title" className="font-display mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {d.vaultChart.title}
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-mint">
                {previewChart ? d.vaultChart.subtitleDemo : d.vaultChart.subtitle}
              </p>
            </div>

            {sum ? (
              <div className="flex flex-wrap items-end gap-6">
                <div>
                  <p className="micro text-mint">{d.vaultChart.now}</p>
                  <p {...USD_LTR_PROPS} className="font-display tnum mt-0.5 text-start text-3xl font-bold tracking-tight text-white sm:text-4xl">
                    {formatVaultUsd(sum.current, "en")}
                  </p>
                  <p {...USD_LTR_PROPS} className={`font-display tnum text-start text-xs font-semibold ${up ? "text-neon-2" : "text-red-300"}`}>
                    {deltaText}
                  </p>
                </div>
                <div className="hidden text-end sm:block">
                  <p className="micro text-mint">{d.vaultChart.change}</p>
                  <p {...USD_LTR_PROPS} className={`font-display tnum mt-1 text-xs font-semibold ${up ? "text-neon-2" : "text-red-300"}`}>
                    {signedMoney(sum.change)} · {signedPercent(sum.changePct)}
                  </p>
                  {updatedText ? (
                    <p className="mt-0.5 text-[11px] text-mint/70">{t(d.vaultChart.updated, { time: updatedText })}</p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div
            className="relative mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule/60 pt-3 text-[11px] text-mint"
            role="group"
            aria-label={d.vaultChart.candleLegend}
          >
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <span aria-hidden="true" className="h-2.5 w-2 rounded-sm bg-neon-2" />
              {d.vaultChart.bullish}
            </span>
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <span aria-hidden="true" className="h-2.5 w-2 rounded-sm bg-red-300" />
              {d.vaultChart.bearish}
            </span>
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <span aria-hidden="true" className="h-2.5 w-2 rounded-sm bg-mint/50" />
              {d.vaultChart.unchanged}
            </span>
          </div>

          <div className="relative mt-4 overflow-hidden rounded-2xl border border-rule bg-black/30">
            <div className="flex h-11 items-center justify-end border-b border-rule/60 px-2">
              <button
                type="button"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-label={d.vaultChart.fullscreen}
                title={d.vaultChart.fullscreen}
                className="focus-ring flex items-center gap-1.5 rounded-full border border-neon/40 bg-black/70 px-3 py-1.5 text-[11px] font-bold text-neon-2 transition-colors hover:bg-neon/15"
              >
                <IconExpand />
                <span className="hidden sm:inline">{d.vaultChart.fullscreen}</span>
              </button>
            </div>
            <div className="relative h-[260px] sm:h-[310px]">{body}</div>
          </div>

          <p className="relative mt-3 text-[11px] leading-6 text-mint/70">{d.vaultChart.cardNote}</p>
          {includeOnchainTreasury ? (
            <div className="relative mt-3 max-w-xl">
              <OnchainTreasury demo={previewChart} compact />
            </div>
          ) : null}
        </div>
      </div>

      <AnimatePresence>
        {open ? (
          <motion.div
            key="vault-modal"
            className="fixed inset-0 z-[88] flex items-center justify-center bg-[#020605]/85 backdrop-blur-md sm:p-6"
            onClick={() => setOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="vault-modal-title"
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex h-[100dvh] w-full max-w-[1400px] flex-col overflow-hidden border border-neon/20 bg-[#050b09] shadow-[0_40px_120px_-30px_rgba(16,226,142,0.35)] sm:h-[min(92vh,900px)] sm:rounded-2xl"
            >
              <header className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3 sm:px-6">
                <div className="min-w-0">
                  <p className={`micro flex flex-wrap items-center gap-2 ${previewChart ? "text-foil" : "text-neon-2"}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${previewChart ? "bg-foil" : "live-dot bg-neon-2"}`} />
                    {previewChart ? d.vaultChart.kickerDemo : d.vaultChart.kicker}
                    {previewChart ? (
                      <span className="inline-flex items-center rounded-full border border-foil/30 bg-foil/10 px-2 py-0.5 text-[9px] font-bold tracking-[0.08em] text-foil" dir="ltr">
                        DEMO DISPLAY ONLY
                      </span>
                    ) : null}
                  </p>
                  <h3 id="vault-modal-title" className="truncate text-lg font-black text-white">
                    {d.vaultChart.title}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <div data-testid="modal-5m-summary" className="hidden items-center gap-2 rounded-full border border-rule bg-white/[0.03] px-3 py-1 text-xs text-mint tabular-nums sm:inline-flex" dir="ltr" style={ISOLATE}>
                    <span className="live-dot h-2 w-2 rounded-full bg-neon-2" />
                    <span>5m</span>
                    <span className="font-mono text-ink">{countdownText}</span>
                    <span className="text-rule">|</span>
                    <span className="font-mono text-neon-2" {...USD_LTR_PROPS}>+{formatVaultUsd(activeBucketInflow, "en")}</span>
                    <span className="font-mono text-red-300" {...USD_LTR_PROPS}>-{formatVaultUsd(activeBucketOutflow, "en")}</span>
                  </div>
                  {updatedText ? <span className="hidden text-[11px] text-mint/70 md:inline">{t(d.vaultChart.updated, { time: updatedText })}</span> : null}
                  <button
                    ref={closeRef}
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label={d.vaultChart.close}
                    className="focus-ring flex h-10 w-10 items-center justify-center rounded-xl border border-rule text-mint transition-colors hover:text-white"
                  >
                    <IconClose />
                  </button>
                </div>
              </header>

              <div className="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-3 sm:px-6">
                <div role="radiogroup" aria-label={d.vaultChart.tfLabel} className="flex rounded-xl border border-rule bg-black/40 p-1">
                  {TFS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={tf === k}
                      onClick={() => setTf(k)}
                      className={`focus-ring rounded-lg px-3 py-2 text-[12px] font-bold transition-colors ${
                        tf === k ? "bg-neon/15 text-neon-2" : "text-mint hover:text-white"
                      }`}
                    >
                      {tfLabel[k]}
                    </button>
                  ))}
                </div>

                <div role="group" aria-label={d.vaultChart.toolsLabel} className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={showMa}
                    onClick={() => setShowMa((v) => !v)}
                    className={`focus-ring rounded-xl border px-3 py-2 text-[12px] font-bold transition-colors ${
                      showMa ? "border-foil/50 bg-foil/10 text-foil" : "border-rule text-mint hover:text-white"
                    }`}
                  >
                    {d.vaultChart.ma}
                  </button>
                  <button
                    type="button"
                    aria-pressed={showVol}
                    onClick={() => setShowVol((v) => !v)}
                    className={`focus-ring rounded-xl border px-3 py-2 text-[12px] font-bold transition-colors ${
                      showVol ? "border-foil/50 bg-foil/10 text-foil" : "border-rule text-mint hover:text-white"
                    }`}
                  >
                    {d.vaultChart.volume}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => current && downloadCsv(current.candles, tf)}
                  disabled={!current || current.candles.length === 0}
                  className="focus-ring ms-auto rounded-xl border border-neon/40 px-3 py-2 text-[12px] font-bold text-neon-2 transition-colors hover:bg-neon/10 disabled:opacity-40"
                >
                  {d.vaultChart.csv}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-px bg-rule/40 sm:grid-cols-7">
                <Stat label={d.vaultChart.now} value={sum ? formatVaultUsd(sum.current, "en") : "-"} />
                <Stat
                  label={d.vaultChart.change}
                  value={sum ? `${signedMoney(sum.change)} · ${signedPercent(sum.changePct)}` : "-"}
                  tone={up ? "up" : "down"}
                />
                <Stat label={d.vaultChart.high} value={sum ? formatVaultUsd(sum.high, "en") : "-"} />
                <Stat label={d.vaultChart.low} value={sum ? formatVaultUsd(sum.low, "en") : "-"} />
                <Stat label={d.vaultChart.volume} value={sum ? formatVaultUsd(sum.volume, "en") : "-"} />
                <Stat label={d.vaultChart.feesTotal} value={sum ? formatVaultUsd(sum.fees, "en") : "-"} tone="foil" />
                <Stat label={d.vaultChart.count} value={sum ? n(sum.count) : "—"} />
              </div>

              <div className="relative min-h-0 flex-1 bg-[#040a08]">{fullscreenBody ?? body}</div>

              <footer className="border-t border-rule px-4 py-3 text-[11px] leading-6 text-mint/80 sm:px-6">
                <p>{d.vaultChart.hint}</p>
                <p className="mt-1 text-mint/60">{d.vaultChart.disclaimer}</p>
              </footer>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}