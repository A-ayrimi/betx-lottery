import { Leaderboard } from "@/components/Sections";
import { PlatformPageHeading } from "@/components/PlatformPageHeading";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/leaderboard", (dict) => dict.platformNav.leaderboard);
}

export default function LeaderboardPage() {
  return (
    <div>
      <PlatformPageHeading title="leaderboard" />
      <Leaderboard />
    </div>
  );
}
