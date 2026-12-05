export function resolveTicketSlots(
  capacity: number,
  occupiedSlots: readonly number[],
  count: number,
  requestedSlots?: readonly number[],
): number[] | null {
  if (
    !Number.isSafeInteger(capacity) ||
    capacity < 1 ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > capacity
  ) {
    return null;
  }

  const occupied = new Set<number>();
  for (const slot of occupiedSlots) {
    if (!Number.isSafeInteger(slot) || slot < 1 || slot > capacity || occupied.has(slot)) {
      return null;
    }
    occupied.add(slot);
  }

  if (requestedSlots) {
    if (requestedSlots.length !== count) return null;
    const selected = new Set<number>();
    for (const slot of requestedSlots) {
      if (
        !Number.isSafeInteger(slot) ||
        slot < 1 ||
        slot > capacity ||
        occupied.has(slot) ||
        selected.has(slot)
      ) {
        return null;
      }
      selected.add(slot);
    }
    return [...selected].sort((a, b) => a - b);
  }

  const selected: number[] = [];
  for (let slot = 1; slot <= capacity && selected.length < count; slot += 1) {
    if (!occupied.has(slot)) selected.push(slot);
  }
  return selected.length === count ? selected : null;
}
