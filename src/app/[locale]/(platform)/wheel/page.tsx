import { PlatformPageHeading } from "@/components/PlatformPageHeading";
import { Wheel } from "@/components/Wheel";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/wheel", (dict) => dict.platformNav.wheel);
}

export default function WheelPage() {
  return (
    <div>
      <PlatformPageHeading title="wheel" />
      <Wheel />
    </div>
  );
}
