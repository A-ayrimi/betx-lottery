import { decimalNumber, decimalSum, decimalValue, roundDecimal } from "./decimalMoney.ts";

export type TierAllocationInput = {
  priceUsd: number;
  capacity: number;
  prizePercentage: number;
  treasuryPercentage: number;
  adminPercentage: number;
};

export type TierAmounts = {
  totalPool: number;
  prize: number;
  treasury: number;
  admin: number;
  fee: number;
};

export function deriveTierAmounts(input: TierAllocationInput): TierAmounts {
  const rawValues = [
    input.priceUsd,
    input.capacity,
    input.prizePercentage,
    input.treasuryPercentage,
    input.adminPercentage,
  ];
  if (!rawValues.every((value) => Number.isFinite(Number(value)))) {
    throw new Error("Tier allocation contains non-numeric values");
  }
  const values = rawValues.map((value) => decimalValue(value));
  const [priceUsd, capacity, prizePercentage, treasuryPercentage, adminPercentage] = values;

  if (priceUsd.lte(0) || capacity.lte(0)) throw new Error("Tier price and capacity must be positive");
  if (!roundDecimal(decimalSum([prizePercentage, treasuryPercentage, adminPercentage])).eq(100)) {
    throw new Error("Tier allocations must sum to 100%");
  }

  const totalPool = roundDecimal(priceUsd.mul(capacity));
  const prize = roundDecimal(totalPool.mul(prizePercentage).div(100));
  const treasury = roundDecimal(totalPool.mul(treasuryPercentage).div(100));
  const admin = roundDecimal(totalPool.minus(prize).minus(treasury));
  const fee = roundDecimal(decimalSum([treasury, admin]));

  return {
    totalPool: decimalNumber(totalPool),
    prize: decimalNumber(prize),
    treasury: decimalNumber(treasury),
    admin: decimalNumber(admin),
    fee: decimalNumber(fee),
  };
}

export const WINNERS_PER_POOL = 1;

export const WINNER_AMOUNTS_BY_CODE: Readonly<Record<string, readonly [number]>> = {
  starter_1: [37.5],
  bronze_5: [150],
  silver_10: [225],
  gold_25: [375],
  platinum_50: [800],
  diamond_100: [1200],
  vip_whale_200: [1600],
};

export function winnerAmountsForTier(input: {
  code: string;
  prize?: number;
  rules?: Record<string, unknown> | null;
}): [number] {
  const fromRules = input.rules?.winnerAmountsUsd;
  if (Array.isArray(fromRules) && fromRules.length >= 1) {
    const winnerAmount = Number(fromRules[0]);
    if (Number.isFinite(winnerAmount) && winnerAmount >= 0) return [decimalNumber(roundDecimal(winnerAmount))];
  }
  const mapped = WINNER_AMOUNTS_BY_CODE[input.code];
  if (mapped) return [mapped[0]];
  const prize = Number(input.prize ?? 0);
  return [Number.isFinite(prize) && prize > 0 ? decimalNumber(roundDecimal(prize)) : 0];
}

export function tierLockKey(tierId: number): number {
  return 900000 + Math.floor(tierId);
}
