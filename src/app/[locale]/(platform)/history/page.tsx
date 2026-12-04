import { HistoryOverview } from "@/components/HistoryOverview";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/history", (dict) => dict.platformNav.history, true);
}

export default function HistoryPage() {
  return <HistoryOverview />;
}
