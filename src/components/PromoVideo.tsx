"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";

/**
 * Homepage promotional video — click-to-play, zero bytes fetched until play.
 * - preload="none" keeps first paint free of media cost (poster only, ~120 KB)
 * - single bilingual file; VTT captions for both fa/en side with burned-in text
 * - saveData users get a plain poster + download-style link instead of the player
 */
export function PromoVideo() {
  const { d, locale, href } = useI18n();
  const [saveData, setSaveData] = useState(false);

  useEffect(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    setSaveData(Boolean(nav.connection?.saveData));
  }, []);

  const poster = "/media/betx-promo-poster.jpg";
  const videoSrc = "/media/betx-promo-v3.mp4";

  return (
    <section aria-labelledby="promo-video-title" className="mx-auto w-full max-w-[1240px] px-4 py-12 sm:px-6 lg:py-16">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="max-w-2xl">
          <p className="micro text-foil">{d.homePage.promoKicker}</p>
          <h2 id="promo-video-title" className="mt-3 text-3xl font-black leading-tight text-white sm:text-4xl">
            {d.homePage.promoTitle}
          </h2>
        </div>
        <p className="max-w-xs text-xs leading-6 text-slate-400">
          {d.homePage.promoCaption}
          <Link href={href("/responsible-gaming")} className="focus-ring rounded text-foil underline-offset-4 hover:underline">
            {d.footer.responsible}
          </Link>
        </p>
      </div>

      <div className="relative mt-6 overflow-hidden rounded-3xl border border-foil/25 bg-[#0d1423] shadow-[0_24px_70px_rgba(0,0,0,0.35)]">
        <div className="pointer-events-none absolute inset-x-8 top-0 z-10 h-px bg-gradient-to-r from-transparent via-foil/70 to-transparent" aria-hidden />
        {saveData ? (
          <a
            href={videoSrc}
            className="focus-ring relative block aspect-video w-full bg-cover bg-center"
            style={{ backgroundImage: `url(${poster})` }}
            aria-label={d.homePage.promoTitle}
          >
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/45">
              <span className="flex h-16 w-16 items-center justify-center rounded-full border border-foil/60 bg-black/60 text-foil">
                <svg viewBox="0 0 24 24" className="h-7 w-7 translate-x-[1px]" fill="currentColor" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
              <span className="text-sm font-bold text-foil">{d.homePage.promoTitle}</span>
            </span>
          </a>
        ) : (
          <video
            className="aspect-video h-full w-full"
            controls
            preload="none"
            playsInline
            poster={poster}
            aria-label={d.homePage.promoTitle}
            onPlay={() => {
              try {
                document.dispatchEvent(new CustomEvent("betx:promo-play"));
              } catch {
                /* analytics hook only — never block playback */
              }
            }}
          >
            <source src={videoSrc} type="video/mp4" />
            <track kind="captions" src="/media/betx-promo.fa.vtt" srcLang="fa" label="فارسی" default={locale === "fa"} />
            <track kind="captions" src="/media/betx-promo.en.vtt" srcLang="en" label="English" default={locale !== "fa"} />
          </video>
        )}
      </div>
    </section>
  );
}
