"use client";

import { PlatformPageHeading } from "./PlatformPageHeading";
import { TransparencyPanel } from "./TransparencyPanel";
import { VaultCandleChart } from "./VaultCandleChart";

export function TreasuryOverview() {
  return (
    <div className="min-w-0 overflow-x-hidden">
      <PlatformPageHeading title="treasury" />
      <VaultCandleChart includeOnchainTreasury={false} />
      <TransparencyPanel />
    </div>
  );
}
