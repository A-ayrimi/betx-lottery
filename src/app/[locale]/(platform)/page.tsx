import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomeOverview } from "@/components/HomeOverview";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { buildMetadata, baseUrl } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const d = getDictionary(locale);
  return buildMetadata({ locale, path: "/", title: d.meta.title, description: d.meta.description });
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const d = getDictionary(locale);

  const siteUrl = baseUrl().replace(/\/$/, "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: `BETX — ${d.homePage.promoTitle}`,
    description: d.homePage.summary,
    thumbnailUrl: `${siteUrl}/media/betx-promo-poster.jpg`,
    uploadDate: "2026-12-06",
    duration: "PT56S",
    contentUrl: `${siteUrl}/media/betx-promo-v3.mp4`,
    inLanguage: ["en", "fa"],
  };

  return (
    <>
      {/* VideoObject structured data — helps search/social previews surface the promo */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <HomeOverview />
    </>
  );
}
