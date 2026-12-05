import { PoolsOverview } from "@/components/PoolsOverview";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/pools", (dict) => dict.platformNav.pools);
}

export default function PoolsPage() {
  return <PoolsOverview />;
}
