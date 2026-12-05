"use client";

import { useRouter } from "next/navigation";
import type { Dict } from "@/i18n/dictionaries/en";
import { useI18n } from "@/i18n/client";

export function PlatformPageHeading({ title, description, hideLabel = false }: { title: keyof Dict["platformNav"]; description?: string; hideLabel?: boolean }) {
  const { d, href } = useI18n();
  const router = useRouter();
  return (
    <header className="mx-auto max-w-[1240px] px-4 pt-10 sm:px-6">
      <button
        type="button"
        onClick={() => (window.history.length > 1 ? router.back() : router.push(href("/")))}
        className="focus-ring mb-4 inline-flex items-center gap-1.5 text-xs text-neon-2 underline-offset-4 hover:underline"
      >
        <span>←</span>
        <span>{d.compliance.back}</span>
      </button>
      {hideLabel ? null : <p className="micro text-neon-2">{d.platformNav[title]}</p>}
      <h1 className={`text-3xl font-black text-white sm:text-4xl ${hideLabel ? "" : "mt-2"}`}>{d.platformNav[title]}</h1>
      {description ? <p className="mt-3 max-w-[70ch] text-sm leading-7 text-mint">{description}</p> : null}
    </header>
  );
}
