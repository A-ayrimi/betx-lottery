import assert from "node:assert/strict";
import test from "node:test";
import {
  createWheelServerSeed,
  createWheelSpinNonce,
  isValidWheelClientSeed,
  isValidWheelNonce,
  isValidWheelServerSeed,
  resolveWheelOutcome,
  verifyWheelProof,
  wheelFairnessDigest,
  wheelIndexFromDigest,
  wheelServerSeedCommitment,
} from "../src/lib/wheelFairness.ts";
import { WHEEL_SECTORS, WHEEL_TOTAL_WEIGHT, wheelProbabilitiesByPrize } from "../src/lib/wheel.ts";

const SERVER_SEED = "a".repeat(64);
const CLIENT_SEED = "client-seed-123";
const NONCE = "b".repeat(32);

test("server seed commitment hides the seed and is deterministic", () => {
  const seed = createWheelServerSeed();
  const commitment = wheelServerSeedCommitment(seed);
  assert.match(seed, /^[0-9a-f]{64}$/);
  assert.match(commitment, /^[0-9a-f]{64}$/);
  assert.notEqual(commitment, seed);
  assert.equal(commitment, wheelServerSeedCommitment(seed));
  assert.equal(isValidWheelServerSeed(seed), true);
  assert.equal(isValidWheelServerSeed("short"), false);
});

test("spin nonce is unique and validation rejects weak seeds", () => {
  const first = createWheelSpinNonce();
  const second = createWheelSpinNonce();
  assert.notEqual(first, second);
  assert.equal(isValidWheelNonce(first), true);
  assert.equal(isValidWheelNonce("x"), false);
  assert.equal(isValidWheelClientSeed(CLIENT_SEED), true);
  assert.equal(isValidWheelClientSeed("x"), false);
  assert.throws(() => wheelFairnessDigest(SERVER_SEED, "x", NONCE));
  assert.throws(() => wheelIndexFromDigest("deadbeef"));
});

test("published probabilities match the 212-weight backend table", () => {
  assert.equal(WHEEL_TOTAL_WEIGHT, 212);
  const probabilities = wheelProbabilitiesByPrize();
  assert.deepEqual(
    probabilities.map((item) => [item.valueCents, item.numerator, Number(item.percent.toFixed(2))]),
    [
      [5, 81, 38.21],
      [10, 72, 33.96],
      [25, 43, 20.28],
      [50, 14, 6.6],
      [100, 2, 0.94],
    ],
  );
  assert.equal(probabilities.reduce((total, item) => total + item.numerator, 0), 212);
  assert.equal(WHEEL_SECTORS.reduce((total, item) => total + item.weight, 0), 212);
});

test("outcome is reproducible and verification rejects tampering", () => {
  const outcome = resolveWheelOutcome(SERVER_SEED, CLIENT_SEED, NONCE, 100_000);
  assert.equal(outcome.index, outcome.rawIndex);
  assert.equal(outcome.adjustedForProfit, false);
  assert.equal(outcome.prizeCents, WHEEL_SECTORS[outcome.index].valueCents);
  const proof = {
    serverSeed: SERVER_SEED,
    clientSeed: CLIENT_SEED,
    nonce: NONCE,
    profitCents: 100_000,
    commitment: outcome.commitment,
    digest: outcome.digest,
    index: outcome.index,
    prizeCents: outcome.prizeCents,
  };
  assert.equal(verifyWheelProof(proof).ok, true);
  assert.equal(verifyWheelProof({ ...proof, index: (proof.index + 1) % 12 }).ok, false);
  assert.equal(verifyWheelProof({ ...proof, clientSeed: "other-seed" }).ok, false);
  assert.equal(verifyWheelProof({ ...proof, commitment: "f".repeat(64) }).ok, false);
});

test("profit shortfall is deterministic and independently verifiable", () => {
  let fallback = null;
  for (let i = 0; i < 200 && !fallback; i += 1) {
    const nonce = `fallback-${String(i).padStart(8, "0")}`;
    const candidate = resolveWheelOutcome(SERVER_SEED, CLIENT_SEED, nonce, 4);
    if (candidate.adjustedForProfit) fallback = { nonce, outcome: candidate };
  }
  assert.ok(fallback, "Expected at least one sector above a 4-cent profit shortfall.");
  assert.equal(WHEEL_SECTORS[fallback.outcome.rawIndex].valueCents > 4, true);
  assert.equal(WHEEL_SECTORS[fallback.outcome.index].valueCents, 10);
  assert.equal(fallback.outcome.prizeCents, 0);
  assert.equal(verifyWheelProof({
    serverSeed: SERVER_SEED,
    clientSeed: CLIENT_SEED,
    nonce: fallback.nonce,
    profitCents: 4,
    index: fallback.outcome.index,
    prizeCents: fallback.outcome.prizeCents,
  }).ok, true);
});

test("sample spins stay inside legal sector indices", () => {
  for (let i = 0; i < 200; i += 1) {
    const seed = createWheelServerSeed();
    const nonce = createWheelSpinNonce();
    const outcome = resolveWheelOutcome(seed, CLIENT_SEED, nonce, 100_000);
    assert.ok(outcome.index >= 0 && outcome.index < WHEEL_SECTORS.length);
    assert.equal(verifyWheelProof({
      serverSeed: seed,
      clientSeed: CLIENT_SEED,
      nonce,
      profitCents: 100_000,
      index: outcome.index,
      prizeCents: outcome.prizeCents,
    }).ok, true);
  }
});
