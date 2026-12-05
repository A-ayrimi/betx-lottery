"use client";

import { useEffect, useSyncExternalStore } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { useI18n } from "@/i18n/client";
import { usd } from "@/lib/format";

const emptySubscribe = () => () => {};
const useIsClient = () => useSyncExternalStore(emptySubscribe, () => true, () => false);

/** Dollar amount that rolls smoothly to each new value (odometer feel). */
export function AnimatedMoney({ value, className = "" }: { value: number; className?: string }) {
  const { locale } = useI18n();
  const mounted = useIsClient();
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => usd(v, locale));

  useEffect(() => {
    if (!mounted) return;
    const controls = animate(mv, value, { duration: 1.4, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [mounted, mv, value]);

  if (!mounted) {
    return <span className={className}>{usd(value, locale)}</span>;
  }

  return <motion.span className={className}>{text}</motion.span>;
}
