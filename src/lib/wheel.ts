const sector = (label: string, valueCents: number, weight: number) => ({
  label,
  value: valueCents / 100,
  valueCents,
  weight,
});

export const WHEEL_SECTORS = [
  sector("0.05", 5, 30),
  sector("0.10", 10, 28),
  sector("0.25", 25, 16),
  sector("0.05", 5, 26),
  sector("0.50", 50, 8),
  sector("0.10", 10, 24),
  sector("0.25", 25, 15),
  sector("0.05", 5, 25),
  sector("1.00", 100, 2),
  sector("0.10", 10, 20),
  sector("0.25", 25, 12),
  sector("0.50", 50, 6),
];

export const WHEEL_TOTAL_WEIGHT = WHEEL_SECTORS.reduce((total, item) => total + item.weight, 0);

export type WheelPrizeProbability = {
  value: number;
  valueCents: number;
  weight: number;
  numerator: number;
  denominator: number;
  percent: number;
};

export function wheelProbabilitiesByPrize(): WheelPrizeProbability[] {
  const grouped = new Map<number, number>();
  for (const item of WHEEL_SECTORS) {
    grouped.set(item.valueCents, (grouped.get(item.valueCents) ?? 0) + item.weight);
  }
  return Array.from(grouped.entries())
    .sort(([a], [b]) => a - b)
    .map(([valueCents, numerator]) => ({
      value: valueCents / 100,
      valueCents,
      weight: numerator,
      numerator,
      denominator: WHEEL_TOTAL_WEIGHT,
      percent: (numerator * 100) / WHEEL_TOTAL_WEIGHT,
    }));
}
