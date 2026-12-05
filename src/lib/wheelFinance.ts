export type WheelLedgerOperation = "reward-credit" | "vault-debit" | "wheel-budget-debit" | "loyalty-credit";

export const WHEEL_MAX_CENTS = 999_999_999_999;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DECIMAL_PATTERN = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

function fnv1a(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function deterministicUuid(input: string): string {
  const parts = [
    fnv1a(input, 0x811c9dc5),
    fnv1a(input, 0x9e3779b9),
    fnv1a(input, 0x85ebca6b),
    fnv1a(input, 0xc2b2ae35),
  ];
  const hex = parts.map((part) => part.toString(16).padStart(8, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function createWheelSpinIdempotencyKey(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") return webCrypto.randomUUID();

  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function isValidWheelIdempotencyKey(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export function scopeWheelSpinIdempotencyKey(userId: number, idempotencyKey: string): string {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    throw new Error(`Invalid wheel spin user id: ${String(userId)}`);
  }
  if (!isValidWheelIdempotencyKey(idempotencyKey)) {
    throw new Error("Invalid wheel spin idempotency key");
  }
  return `wheel-user:${userId}:${idempotencyKey.trim()}`;
}

export function assertWheelCents(cents: number): void {
  if (!Number.isSafeInteger(cents) || Math.abs(cents) > WHEEL_MAX_CENTS) {
    throw new Error(`Invalid wheel monetary amount: ${String(cents)}`);
  }
}

export function parseWheelMoneyToCents(value: string | number | null | undefined): number {
  if (typeof value === "string") {
    const match = DECIMAL_PATTERN.exec(value.trim());
    if (!match) throw new Error(`Invalid wheel monetary amount: ${value}`);
    const whole = Number(match[2]);
    const fraction = Number((match[3] ?? "").padEnd(2, "0"));
    const cents = whole * 100 + fraction;
    const signed = match[1] && cents !== 0 ? -cents : cents;
    assertWheelCents(signed);
    return signed;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`Invalid wheel monetary amount: ${String(value)}`);
    const scaled = value * 100;
    const cents = Math.round(scaled);
    if (Math.abs(scaled - cents) > 1e-6) {
      throw new Error(`Invalid wheel monetary precision: ${String(value)}`);
    }
    assertWheelCents(cents);
    return cents;
  }

  throw new Error(`Invalid wheel monetary amount: ${String(value)}`);
}

export function formatWheelMoney(cents: number): string {
  assertWheelCents(cents);
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

export function wheelLedgerTransactionKey(spinId: number, operation: WheelLedgerOperation): string {
  return `wheel-spin:${spinId}:${operation}`;
}

export function wheelLedgerReference(spinId: number, operation: WheelLedgerOperation): string {
  return deterministicUuid(wheelLedgerTransactionKey(spinId, operation));
}

export function wheelLedgerReferenceForKey(key: string): string {
  return deterministicUuid(`referral-unlock:${key}`);
}

export type WheelPayout =
  | { kind: "cash"; cashCents: number; bonusSpins: 0 }
  | { kind: "loyalty"; cashCents: 0; bonusSpins: 1 };

export function wheelSurplusCents(balanceCents: number, floorCents: number): number {
  assertWheelCents(balanceCents);
  assertWheelCents(floorCents);
  return Math.max(0, balanceCents - floorCents);
}

export function resolveWheelPayout(prizeCents: number, surplusCents: number): WheelPayout {
  assertWheelCents(prizeCents);
  assertWheelCents(surplusCents);
  if (prizeCents > 0 && prizeCents <= surplusCents) {
    return { kind: "cash", cashCents: prizeCents, bonusSpins: 0 };
  }
  return { kind: "loyalty", cashCents: 0, bonusSpins: 1 };
}
