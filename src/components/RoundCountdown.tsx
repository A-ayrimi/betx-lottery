"use client";

import { useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/client";
import { countdownUrgent, formatCountdown } from "@/lib/roundClock";

let nowSnapshot = 0;
let nowTimer: ReturnType<typeof setInterval> | null = null;
const nowListeners = new Set<() => void>();

const updateNowSnapshot = () => {
  nowSnapshot = Date.now();
  nowListeners.forEach((listener) => listener());
};

const subscribeNow = (onChange: () => void) => {
  nowListeners.add(onChange);
  if (!nowTimer) {
    nowSnapshot = Date.now();
    nowTimer = setInterval(updateNowSnapshot, 1000);
  }
  return () => {
    nowListeners.delete(onChange);
    if (nowListeners.size === 0 && nowTimer) {
      clearInterval(nowTimer);
      nowTimer = null;
    }
  };
};

const getNowSnapshot = () => nowSnapshot;
const getServerNowSnapshot = () => 0;

export function useNow() {
  return useSyncExternalStore(subscribeNow, getNowSnapshot, getServerNowSnapshot);
}

export function RoundCountdown({
  target,
  capacityReached = false,
  compact = false,
  label,
  showWindow = true,
}: {
  target: number;
  capacityReached?: boolean;
  compact?: boolean;
  label?: string;
  showWindow?: boolean;
}) {
  const { d } = useI18n();
  const now = useNow();

  if (capacityReached) {
    return (
      <div className={compact ? "flex flex-wrap items-center gap-2" : "mt-4 flex flex-wrap items-center gap-3"}>
        <span className="micro rounded-full border border-foil/40 bg-foil/10 px-3 py-1.5 font-bold text-foil">
          {d.roundClock.capacity}
        </span>
      </div>
    );
  }

  const urgent = now > 0 && countdownUrgent(target, now);
  const value = now > 0 ? formatCountdown(target, now) : "--d : --h : --m : --s";

  return (
    <div className={compact ? "flex flex-wrap items-center gap-2" : "mt-4 flex flex-wrap items-center gap-3"}>
      <span className={`micro ${urgent ? "font-bold text-foil" : "text-mint"}`}>
        {label || (urgent ? d.roundClock.urgent : d.roundClock.kicker)}
      </span>
      <span
        dir="ltr"
        style={{ unicodeBidi: "isolate" }}
        className={`font-display tnum whitespace-nowrap text-[13px] font-bold ${urgent ? "text-foil" : "text-white"}`}
        aria-live="off"
      >
        {value}
      </span>
      {!compact && showWindow ? <span className="micro text-mint/60">{d.roundClock.window}</span> : null}
    </div>
  );
}
