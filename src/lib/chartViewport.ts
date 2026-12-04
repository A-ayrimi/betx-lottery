export const MIN_BARS = 5;

export interface BarView {
  offset: number;
  count: number;
}

export type TimelineDragMode = "time" | "time-start" | "time-end";

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function minCount(total: number) {
  return Math.max(1, Math.min(MIN_BARS, total));
}

export function clampBarView(view: BarView, total: number): BarView {
  const maxVisible = Math.max(1, total);
  const count = clamp(Math.round(view.count), minCount(total), maxVisible);
  const offset = clamp(Math.round(view.offset), 0, Math.max(0, total - count));
  return { offset, count };
}

export function resizeBarView(
  view: BarView,
  total: number,
  mode: TimelineDragMode,
  deltaBars: number,
): BarView {
  if (total < 1) return { offset: 0, count: 1 };
  const start = clampBarView(view, total);
  const right = start.offset + start.count;
  const minimum = minCount(total);

  if (mode === "time-start") {
    const nextOffset = clamp(Math.round(start.offset + deltaBars), 0, right - minimum);
    return clampBarView({ offset: nextOffset, count: right - nextOffset }, total);
  }

  if (mode === "time-end") {
    const nextRight = clamp(Math.round(right + deltaBars), start.offset + minimum, total);
    return clampBarView({ offset: start.offset, count: nextRight - start.offset }, total);
  }

  return clampBarView({ offset: start.offset + deltaBars, count: start.count }, total);
}

export function zoomBarView(
  view: BarView,
  total: number,
  deltaY: number,
  anchorRatio = 0.5,
): BarView {
  if (total < 1) return { offset: 0, count: 1 };
  const start = clampBarView(view, total);
  if (deltaY === 0) return start;

  const factor = clamp(Math.exp(deltaY / 260), 0.72, 1.38);
  const rawNext = start.count * factor;
  const stepAdjust = deltaY > 0 ? Math.ceil(rawNext) : Math.floor(rawNext);
  const nextCount = clamp(
    rawNext === start.count ? start.count + (deltaY > 0 ? 1 : -1) : stepAdjust,
    minCount(total),
    total,
  );

  const ratio = clamp(anchorRatio, 0, 1);
  const anchor = start.offset + ratio * start.count;
  return clampBarView(
    { offset: anchor - ratio * nextCount, count: nextCount },
    total,
  );
}

export function panBarView(view: BarView, total: number, deltaBars: number): BarView {
  if (total < 1) return { offset: 0, count: 1 };
  const start = clampBarView(view, total);
  return clampBarView({ offset: start.offset + deltaBars, count: start.count }, total);
}

export function wheelBars(deltaX: number, deltaY: number, shiftKey: boolean, plotWidth: number) {
  const horizontal = Math.abs(deltaX) > 0 ? deltaX : shiftKey ? deltaY : 0;
  if (horizontal === 0) return 0;
  const pxPerBar = Math.max(12, plotWidth / 16);
  const rawBars = horizontal / pxPerBar;
  return rawBars > 0 ? Math.max(0.5, rawBars) : Math.min(-0.5, rawBars);
}