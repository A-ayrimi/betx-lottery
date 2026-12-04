const HOUR_MS = 60 * 60 * 1000;
export const ROUND_WINDOW_MIN_MS = 48 * HOUR_MS;
export const ROUND_WINDOW_MAX_MS = 72 * HOUR_MS;

const pad = (value: number) => String(value).padStart(2, "0");

export function clampRoundWindow(durationMs: number) {
  if (!Number.isFinite(durationMs)) return ROUND_WINDOW_MAX_MS;
  return Math.max(ROUND_WINDOW_MIN_MS, Math.min(ROUND_WINDOW_MAX_MS, durationMs));
}

export function roundWindowTarget(closesAt: string | null | undefined, nowMs = Date.now()) {
  const close = closesAt ? Date.parse(closesAt) : Number.NaN;
  if (!Number.isFinite(close)) return nowMs + ROUND_WINDOW_MAX_MS;
  return nowMs + clampRoundWindow(close - nowMs);
}

export function ticketWindowTarget(createdAt: string, roundClosesAt?: string | null) {
  const start = Date.parse(createdAt);
  const close = roundClosesAt ? Date.parse(roundClosesAt) : Number.NaN;
  if (!Number.isFinite(start)) return Date.now() + ROUND_WINDOW_MAX_MS;
  const duration = Number.isFinite(close) ? clampRoundWindow(close - start) : ROUND_WINDOW_MAX_MS;
  return start + duration;
}

export function formatCountdown(targetMs: number, nowMs = Date.now()) {
  const left = Math.max(0, targetMs - nowMs);
  const days = Math.floor(left / (24 * HOUR_MS));
  const hours = Math.floor((left % (24 * HOUR_MS)) / HOUR_MS);
  const minutes = Math.floor((left % HOUR_MS) / 60000);
  const seconds = Math.floor((left % 60000) / 1000);
  return `${pad(days)}d : ${pad(hours)}h : ${pad(minutes)}m : ${pad(seconds)}s`;
}

export function countdownUrgent(targetMs: number, nowMs = Date.now()) {
  return targetMs - nowMs > 0 && targetMs - nowMs < HOUR_MS;
}
