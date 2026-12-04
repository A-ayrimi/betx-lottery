import Decimal from "decimal.js";

export const MONEY_DECIMALS = 2;

const MoneyDecimal = Decimal.clone({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export function decimalValue(value: Decimal.Value): Decimal {
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new Error("Decimal value must be finite");
  }
  if (Decimal.isDecimal(value) && !value.isFinite()) {
    throw new Error("Decimal value must be finite");
  }
  return new MoneyDecimal(typeof value === "number" ? String(value) : value);
}

export function decimalSum(values: readonly Decimal.Value[]): Decimal {
  return values.reduce<Decimal>((sum, value) => sum.plus(decimalValue(value)), new MoneyDecimal(0));
}

export function roundDecimal(value: Decimal.Value, places = MONEY_DECIMALS): Decimal {
  return decimalValue(value).toDecimalPlaces(places, MoneyDecimal.ROUND_HALF_UP);
}

export function decimalNumber(value: Decimal.Value): number {
  const rounded = roundDecimal(value);
  const result = Number(rounded.toFixed(MONEY_DECIMALS));
  return Number.isFinite(result) ? result : 0;
}
