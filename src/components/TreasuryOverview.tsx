"use client";

import { PlatformPageHeading } from "./PlatformPageHeading";
import { TransparencyPanel } from "./TransparencyPanel";
import { VaultCandleChart } from "./VaultCandleChart";

export function TreasuryOverview() {
  return (
    <div>
      <PlatformPageHeading title="treasury" />
      <VaultCandleChart includeOnchainTreasury={false} />
      <TransparencyPanel />
    </div>
  );
}
