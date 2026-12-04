import { PlatformPageHeading } from "@/components/PlatformPageHeading";
import { WeeklyJackpotWidget } from "@/components/WeeklyJackpotWidget";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/jackpot", (dict) => dict.platformNav.jackpot);
}

export default function JackpotPage() {
  return (
    <>
      <PlatformPageHeading title="jackpot" />
      <WeeklyJackpotWidget />
    </>
  );
}
