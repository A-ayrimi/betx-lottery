import { DashboardOverview } from "@/components/DashboardOverview";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/dashboard", (dict) => dict.platformNav.dashboard, true);
}

export default function DashboardPage() {
  return <DashboardOverview />;
}
