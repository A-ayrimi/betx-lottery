import type { Metadata } from "next";
import { PoolDetail } from "@/components/PoolDetail";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { buildMetadata } from "@/lib/site";

type Props = { params: Promise<{ locale: string; level: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, level } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);
  return buildMetadata({
    locale,
    path: `/pools/${encodeURIComponent(level)}`,
    title: `${level} · ${dict.platformNav.pools}`,
  });
}

export default async function PoolLevelPage({ params }: Props) {
  const { level } = await params;
  return <PoolDetail level={level} />;
}
