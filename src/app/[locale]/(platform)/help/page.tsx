import { HelpOverview } from "@/components/HelpOverview";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/help", (dict) => dict.platformNav.help);
}

export default function HelpPage() {
  return <HelpOverview />;
}
