function secureRandomIndex(maxExclusive: number): number {
  const range = 0x1_0000_0000;
  if (!Number.isSafeInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > range) {
    throw new RangeError("Invalid random selection range");
  }
  if (!globalThis.crypto?.getRandomValues) throw new Error("Secure random selection is unavailable");

  const limit = range - (range % maxExclusive);
  const value = new Uint32Array(1);
  do {
    globalThis.crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % maxExclusive;
}

export function pickRandomSlots(
  availableSlots: readonly number[],
  count: number,
  randomIndex: (maxExclusive: number) => number = secureRandomIndex,
): number[] {
  const slots = [...new Set(availableSlots.filter((slot) => Number.isSafeInteger(slot) && slot > 0))];
  const requested = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const take = Math.min(requested, slots.length);

  for (let index = 0; index < take; index += 1) {
    const offset = randomIndex(slots.length - index);
    if (!Number.isInteger(offset) || offset < 0 || offset >= slots.length - index) {
      throw new RangeError("Random source returned an invalid index");
    }
    const selected = index + offset;
    [slots[index], slots[selected]] = [slots[selected], slots[index]];
  }

  return slots.slice(0, take).sort((a, b) => a - b);
}

export function deriveTicketSelectionSummary(
  selectedSlots: readonly number[],
  availableSlots: ReadonlySet<number>,
  requiredQuantity: number,
  remaining: number,
  ticketPrice: number,
) {
  const selectedCount = selectedSlots.length;
  const uniqueCount = new Set(selectedSlots).size;
  const canContinue =
    selectedCount > 0 &&
    selectedCount === requiredQuantity &&
    selectedCount <= remaining &&
    uniqueCount === selectedCount &&
    selectedSlots.every((slot) => availableSlots.has(slot));

  return {
    selectedCount,
    total: selectedCount * ticketPrice,
    canContinue,
  };
}
