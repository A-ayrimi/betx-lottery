import type { Metadata } from "next";
import type { Dict } from "@/i18n/dictionaries/en";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { buildMetadata } from "@/lib/site";

export async function platformPageMetadata(
  params: Promise<{ locale: string }>,
  path: string,
  titleFor: (dict: Dict) => string,
  noindex = false,
): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);
  const metadata = buildMetadata({ locale, path, title: titleFor(dict) });
  return noindex ? { ...metadata, robots: { index: false, follow: false } } : metadata;
}
