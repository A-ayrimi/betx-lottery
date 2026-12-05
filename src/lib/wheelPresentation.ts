export type WheelResultPresentation =
  | {
      kind: "cash";
      cashAmount: number;
      bonusSpins: number;
      adjustedForProfit: boolean;
    }
  | {
      kind: "bonus-spin";
      cashAmount: 0;
      bonusSpins: number;
      adjustedForProfit: boolean;
    }
  | {
      kind: "zero";
      cashAmount: 0;
      bonusSpins: 0;
      adjustedForProfit: boolean;
    };

export function resolveWheelResultPresentation(input: {
  cashAmount: number;
  bonusSpins: number;
  adjustedForProfit: boolean;
}): WheelResultPresentation | null {
  const { cashAmount, bonusSpins, adjustedForProfit } = input;
  if (
    !Number.isFinite(cashAmount) ||
    cashAmount < 0 ||
    !Number.isSafeInteger(bonusSpins) ||
    bonusSpins < 0
  ) {
    return null;
  }

  if (cashAmount > 0) {
    return { kind: "cash", cashAmount, bonusSpins, adjustedForProfit };
  }
  if (bonusSpins > 0) {
    return { kind: "bonus-spin", cashAmount: 0, bonusSpins, adjustedForProfit };
  }
  return { kind: "zero", cashAmount: 0, bonusSpins: 0, adjustedForProfit };
}
