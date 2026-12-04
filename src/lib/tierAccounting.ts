import { decimalNumber, decimalSum, decimalValue, roundDecimal } from "./decimalMoney.ts";

export type TierObligationInput = {
  totalPool: number;
  prize: number;
  treasury: number;
  admin: number;
  postedOut: number;
  pendingOut: number;
};

export type TierObligationSummary = {
  grossObligation: number;
  outflow: number;
  reservedOut: number;
  netObligation: number;
  balanced: boolean;
};

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return decimalNumber(roundDecimal(value));
}

export function summarizeTierObligation(input: TierObligationInput): TierObligationSummary {
  const totalPool = roundDecimal(input.totalPool);
  const prize = roundDecimal(input.prize);
  const treasury = roundDecimal(input.treasury);
  const admin = roundDecimal(input.admin);
  const postedOut = roundDecimal(input.postedOut);
  const pendingOut = roundDecimal(input.pendingOut);
  const grossObligation = roundDecimal(decimalSum([prize, treasury, admin]));
  const outflow = roundDecimal(postedOut);
  const reservedOut = roundDecimal(pendingOut);

  return {
    grossObligation: decimalNumber(grossObligation),
    outflow: decimalNumber(outflow),
    reservedOut: decimalNumber(reservedOut),
    netObligation: decimalNumber(roundDecimal(grossObligation.minus(outflow))),
    balanced: totalPool.eq(grossObligation),
  };
}

export function totalNetObligation(summaries: readonly TierObligationSummary[]): number {
  return decimalNumber(roundDecimal(decimalSum(summaries.map((item) => item.netObligation))));
}

export function assessTreasuryCoverage(input: {
  onchainUsdc: number | null;
  userBalances: number;
  unmatchedDeposits: number;
  netObligations: number;
}): {
  expectedLiabilities: number;
  delta: number | null;
  covered: boolean | null;
} {
  const expectedLiabilities = decimalNumber(
    roundDecimal(decimalSum([input.userBalances, input.unmatchedDeposits, input.netObligations])),
  );
  if (input.onchainUsdc === null || !Number.isFinite(input.onchainUsdc)) {
    return { expectedLiabilities, delta: null, covered: null };
  }
  const delta = decimalNumber(roundDecimal(decimalValue(input.onchainUsdc).minus(expectedLiabilities)));
  return { expectedLiabilities, delta, covered: delta >= 0 };
}
