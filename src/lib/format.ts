import { intlTags, isLocale, type Locale } from "@/i18n/config";

export const LTR_ISOLATE: React.CSSProperties = {
  direction: "ltr",
  unicodeBidi: "isolate",
};

export function formatNumber(
  value: number | string,
  _locale: Locale,
  options?: Intl.NumberFormatOptions,
) {
  const resolved: Intl.NumberFormatOptions = options ?? {};
  return new Intl.NumberFormat("en-US", resolved).format(Number(value));
}

export const formatPadded = (value: number, locale: Locale, width = 2) =>
  formatNumber(value, locale, { useGrouping: false, minimumIntegerDigits: width });

export const formatPercent = (ratio: number, locale: Locale, options?: Intl.NumberFormatOptions) =>
  formatNumber(ratio, locale, { style: "percent", maximumFractionDigits: 0, ...options });

export const money = (n: number | string, _locale?: Locale) => {
  const value = Number(n);
  if (!Number.isFinite(value)) return "0.00";
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return Object.is(value, -0) || value < 0 ? `-${abs}` : abs;
};

export function usd(n: number | string, _locale: Locale) {
  const value = Number(n);
  if (!Number.isFinite(value)) return "$0.00";
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return Object.is(value, -0) || value < 0 ? `-$${abs}` : `$${abs}`;
}

export function signedUsd(n: number | string, locale: Locale) {
  const value = Number(n);
  return `${value >= 0 && !Object.is(value, -0) ? "+" : ""}${usd(value, locale)}`;
}

export function formatLtrDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(date);
}

export const formatCurrency = (n: number | string, locale: Locale) => usd(n, locale);

export const USD_LTR_PROPS = {
  dir: "ltr" as const,
  style: LTR_ISOLATE,
};

const DURATION_UNITS: Record<Locale, { day: string; hour: string; minute: string }> = {
  en: { day: "d", hour: "h", minute: "m" },
  es: { day: "d", hour: "h", minute: "min" },
  fa: { day: "روز", hour: "ساعت", minute: "دقیقه" },
  ar: { day: "يوم", hour: "ساعة", minute: "دقيقة" },
  tr: { day: "g", hour: "sa", minute: "dk" },
  ru: { day: "д", hour: "ч", minute: "мин" },
};

export function formatDurationMinutes(minutes: number | string, locale: Locale) {
  const safeLocale: Locale = isLocale(locale) ? locale : "en";
  const value = Math.max(0, Math.round(Number(minutes) || 0));
  const units = DURATION_UNITS[safeLocale];
  if (value > 0 && value % 1440 === 0) {
    return `${formatNumber(value / 1440, safeLocale, { useGrouping: false })} ${units.day}`;
  }
  if (value > 0 && value % 60 === 0) {
    return `${formatNumber(value / 60, safeLocale, { useGrouping: false })} ${units.hour}`;
  }
  return `${formatNumber(value, safeLocale, { useGrouping: false })} ${units.minute}`;
}
