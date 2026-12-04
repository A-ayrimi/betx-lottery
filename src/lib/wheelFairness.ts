import { createHash, createHmac, randomBytes } from "node:crypto";
import { WHEEL_SECTORS, WHEEL_TOTAL_WEIGHT } from "./wheel.ts";

const CLIENT_SEED_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const SERVER_SEED_PATTERN = /^[0-9a-f]{64}$/i;
const NONCE_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const UNIFORM_LIMIT = Math.floor(0x1_0000_0000 / WHEEL_TOTAL_WEIGHT) * WHEEL_TOTAL_WEIGHT;

export type WheelFairnessProof = {
  serverSeed: string;
  clientSeed: string;
  nonce: string;
  profitCents: number;
  commitment?: string;
  digest?: string;
  index?: number;
  prizeCents?: number;
};

export type WheelFairnessOutcome = {
  commitment: string;
  digest: string;
  rawBucket: number;
  rawIndex: number;
  index: number;
  prizeCents: number;
  profitCents: number;
  adjustedForProfit: boolean;
};

export type WheelFairnessReceipt = WheelFairnessOutcome & {
  serverSeed: string;
  clientSeed: string;
  nonce: string;
  verified: boolean;
};

export type WheelSpinCommitment = {
  commitmentId: number;
  nonce: string;
  commitment: string;
  expiresAt: string;
  algorithm: string;
};

export function createWheelServerSeed(): string {
  return randomBytes(32).toString("hex");
}

export function createWheelSpinNonce(): string {
  return randomBytes(16).toString("hex");
}

export function isValidWheelClientSeed(value: unknown): value is string {
  return typeof value === "string" && CLIENT_SEED_PATTERN.test(value);
}

export function isValidWheelServerSeed(value: unknown): value is string {
  return typeof value === "string" && SERVER_SEED_PATTERN.test(value);
}

export function isValidWheelNonce(value: unknown): value is string {
  return typeof value === "string" && NONCE_PATTERN.test(value);
}

export function wheelServerSeedCommitment(serverSeed: string): string {
  if (!isValidWheelServerSeed(serverSeed)) throw new Error("Invalid wheel server seed");
  return createHash("sha256").update(`BETX-WHEEL-COMMIT-V1:${serverSeed}`).digest("hex");
}

export function wheelFairnessDigest(serverSeed: string, clientSeed: string, nonce: string): string {
  if (!isValidWheelServerSeed(serverSeed)) throw new Error("Invalid wheel server seed");
  if (!isValidWheelClientSeed(clientSeed)) throw new Error("Invalid wheel client seed");
  if (!isValidWheelNonce(nonce)) throw new Error("Invalid wheel spin nonce");
  return createHmac("sha256", serverSeed)
    .update(`BETX-WHEEL-OUTCOME-V1:${nonce}:${clientSeed}`)
    .digest("hex");
}

export function wheelIndexFromDigest(digest: string): number {
  if (!/^[0-9a-f]{64}$/i.test(digest)) throw new Error("Invalid wheel fairness digest");
  for (let offset = 0; offset + 8 <= digest.length; offset += 8) {
    const value = parseInt(digest.slice(offset, offset + 8), 16);
    if (value < UNIFORM_LIMIT) return value % WHEEL_TOTAL_WEIGHT;
  }
  return parseInt(digest.slice(0, 8), 16) % WHEEL_TOTAL_WEIGHT;
}

function sectorIndexFromBucket(bucket: number): number {
  let cumulative = 0;
  for (let index = 0; index < WHEEL_SECTORS.length; index += 1) {
    cumulative += WHEEL_SECTORS[index].weight;
    if (bucket < cumulative) return index;
  }
  return WHEEL_SECTORS.length - 1;
}

export function resolveWheelOutcome(
  serverSeed: string,
  clientSeed: string,
  nonce: string,
  profitCents: number,
): WheelFairnessOutcome {
  if (!Number.isSafeInteger(profitCents)) throw new Error("Invalid wheel profit amount");
  const commitment = wheelServerSeedCommitment(serverSeed);
  const digest = wheelFairnessDigest(serverSeed, clientSeed, nonce);
  const rawBucket = wheelIndexFromDigest(digest);
  const rawIndex = sectorIndexFromBucket(rawBucket);
  let index = rawIndex;
  if (WHEEL_SECTORS[index].valueCents > profitCents) {
    index = WHEEL_SECTORS.findIndex((s) => s.valueCents === 10);
  }
  const prizeCents = profitCents >= WHEEL_SECTORS[index].valueCents ? WHEEL_SECTORS[index].valueCents : 0;
  return {
    commitment,
    digest,
    rawBucket,
    rawIndex,
    index,
    prizeCents,
    profitCents,
    adjustedForProfit: rawIndex !== index,
  };
}

export function verifyWheelProof(proof: WheelFairnessProof) {
  if (!isValidWheelServerSeed(proof.serverSeed)) {
    return { ok: false as const, error: "invalidServerSeed" };
  }
  if (!isValidWheelClientSeed(proof.clientSeed)) {
    return { ok: false as const, error: "invalidClientSeed" };
  }
  if (!isValidWheelNonce(proof.nonce)) {
    return { ok: false as const, error: "invalidNonce" };
  }
  const computed = resolveWheelOutcome(proof.serverSeed, proof.clientSeed, proof.nonce, proof.profitCents);
  const matches =
    (proof.commitment === undefined || proof.commitment === computed.commitment) &&
    (proof.digest === undefined || proof.digest === computed.digest) &&
    (proof.index === undefined || proof.index === computed.index) &&
    (proof.prizeCents === undefined || proof.prizeCents === computed.prizeCents);
  return { ok: matches, ...computed };
}
