import { TreasuryOverview } from "@/components/TreasuryOverview";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/treasury", (dict) => dict.platformNav.treasury);
}

export default function TreasuryPage() {
  return <TreasuryOverview />;
}
