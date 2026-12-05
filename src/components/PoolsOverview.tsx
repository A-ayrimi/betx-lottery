"use client";

import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { TierCards } from "./TierCards";

export function PoolsOverview() {
  const router = useRouter();
  const { href } = useI18n();

  return (
    <TierCards onSelectTier={(code) => router.push(href(`/pools/${encodeURIComponent(code)}`))} />
  );
}
