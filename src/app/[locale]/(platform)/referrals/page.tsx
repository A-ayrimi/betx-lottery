import { Invite } from "@/components/Sections";
import { PlatformPageHeading } from "@/components/PlatformPageHeading";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/referrals", (dict) => dict.platformNav.referrals, true);
}

export default function ReferralsPage() {
  return (
    <div>
      <PlatformPageHeading title="referrals" hideLabel />
      <Invite />
    </div>
  );
}
