import { Wallet } from "@/components/Wallet";
import { platformPageMetadata } from "@/lib/platformMetadata";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata({ params }: Props) {
  return platformPageMetadata(params, "/wallet", (dict) => dict.platformNav.wallet, true);
}

export default function WalletPage() {
  return <Wallet />;
}
