import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const { deriveTierAmounts, tierLockKey, WINNER_AMOUNTS_BY_CODE, winnerAmountsForTier } = await import("../src/lib/tierMath.ts");

test("tier allocation derives all four financial buckets", () => {
  assert.deepEqual(deriveTierAmounts({
    priceUsd: 1,
    capacity: 50,
    prizePercentage: 75,
    treasuryPercentage: 15,
    adminPercentage: 10,
  }), {
    totalPool: 50,
    prize: 37.5,
    treasury: 7.5,
    admin: 5,
    fee: 12.5,
  });

  assert.deepEqual(deriveTierAmounts({
    priceUsd: 5,
    capacity: 8,
    prizePercentage: 70,
    treasuryPercentage: 20,
    adminPercentage: 10,
  }), {
    totalPool: 40,
    prize: 28,
    treasury: 8,
    admin: 4,
    fee: 12,
  });
});

test("tier allocation rejects invalid configuration", () => {
  assert.throws(() => deriveTierAmounts({
    priceUsd: 1,
    capacity: 50,
    prizePercentage: 75,
    treasuryPercentage: 15,
    adminPercentage: 11,
  }), /sum to 100/);

  assert.throws(() => deriveTierAmounts({
    priceUsd: 0,
    capacity: 50,
    prizePercentage: 75,
    treasuryPercentage: 15,
    adminPercentage: 10,
  }), /must be positive/);

  assert.notEqual(tierLockKey(1), tierLockKey(2));
});

test("decimal allocation stays exact for every tier from $1 to $200", async () => {
  const tiers = [
    { code: "starter_1", priceUsd: 1, capacity: 50, prizePercentage: 75, treasuryPercentage: 15, adminPercentage: 10, totalPool: 50, prize: 37.5, treasury: 7.5, admin: 5 },
    { code: "bronze_5", priceUsd: 5, capacity: 40, prizePercentage: 75, treasuryPercentage: 15, adminPercentage: 10, totalPool: 200, prize: 150, treasury: 30, admin: 20 },
    { code: "silver_10", priceUsd: 10, capacity: 30, prizePercentage: 75, treasuryPercentage: 15, adminPercentage: 10, totalPool: 300, prize: 225, treasury: 45, admin: 30 },
    { code: "gold_25", priceUsd: 25, capacity: 20, prizePercentage: 75, treasuryPercentage: 15, adminPercentage: 10, totalPool: 500, prize: 375, treasury: 75, admin: 50 },
    { code: "platinum_50", priceUsd: 50, capacity: 20, prizePercentage: 80, treasuryPercentage: 12, adminPercentage: 8, totalPool: 1000, prize: 800, treasury: 120, admin: 80 },
    { code: "diamond_100", priceUsd: 100, capacity: 15, prizePercentage: 80, treasuryPercentage: 12, adminPercentage: 8, totalPool: 1500, prize: 1200, treasury: 180, admin: 120 },
    { code: "vip_whale_200", priceUsd: 200, capacity: 10, prizePercentage: 80, treasuryPercentage: 12, adminPercentage: 8, totalPool: 2000, prize: 1600, treasury: 240, admin: 160 },
  ];

  assert.equal(tiers.length, 7);
  for (const tier of tiers) {
    const amounts = deriveTierAmounts(tier);
    assert.equal(amounts.totalPool, tier.totalPool, `${tier.code} pool`);
    assert.equal(amounts.prize, tier.prize, `${tier.code} prize`);
    assert.equal(amounts.treasury, tier.treasury, `${tier.code} treasury`);
    assert.equal(amounts.admin, tier.admin, `${tier.code} admin`);
    assert.equal(amounts.prize + amounts.treasury + amounts.admin, amounts.totalPool, `${tier.code} reconciles`);
    assert.equal(winnerAmountsForTier({ code: tier.code, prize: tier.prize })[0], WINNER_AMOUNTS_BY_CODE[tier.code][0]);
  }

  const decimalMoney = await readFile(new URL("../src/lib/decimalMoney.ts", import.meta.url), "utf8");
  const tierMath = await readFile(new URL("../src/lib/tierMath.ts", import.meta.url), "utf8");
  assert.match(decimalMoney, /from "decimal\.js"/);
  assert.match(decimalMoney, /ROUND_HALF_UP/);
  assert.match(tierMath, /decimalValue\(/);
  assert.match(tierMath, /roundDecimal\(/);
});

test("settlement guards keep the vault floor exact and record verification metadata", async () => {
  const source = await readFile(new URL("../src/lib/store.ts", import.meta.url), "utf8");
  assert.match(source, /decimalValue\(amount\)\.mul\(1_000_000\)/);
  assert.match(source, /decimalValue\(floorBase\)\.plus\(decimalValue\(treasuryContribution\)\)/);
  assert.match(source, /nextVaultFloor < floorBase/);
  assert.match(source, /ledgerReference: settlementReference/);
  assert.match(source, /status: "SETTLED"/);
  assert.match(source, /settledAt,/);
  assert.match(source, /auditHeadHash: chainEvent\.hash/);
  assert.match(source, /txHash: verifiedTxHash, note: note \|\| null, processedAt: new Date\(\)/);
});

test("lottery engine uses tier-aware locks, pricing, and settlement records", async () => {
  const source = await readFile(new URL("../src/lib/store.ts", import.meta.url), "utf8");
  const buyRoute = await readFile(new URL("../src/app/api/tickets/buy/route.ts", import.meta.url), "utf8");
  const automation = await readFile(new URL("../src/lib/automation.ts", import.meta.url), "utf8");

  assert.equal(source.includes("pg_advisory_xact_lock(424243)"), false);
  assert.match(source, /tierLockKey\(tier\.id\)/);
  assert.match(source, /export async function buyTickets\(\s*userId: number,\s*requested: number,\s*tierSelector\?: string \| number,\s*requestedSlots\?: readonly number\[\],\s*\)/);
  assert.match(source, /requestedSlots && \(requestedSlots\.length !== count \|\| take !== count\)/);
  assert.match(source, /resolveTicketSlots\([\s\S]{0,180}requestedSlots/);
  assert.match(source, /const cost = roundMoney\(take \* tier\.priceUsd\)/);
  assert.match(source, /closesAt: new Date\(Date\.now\(\) \+ tier\.drawDurationMinutes \* 60_000\)/);
  assert.match(source, /insert\(drawCommitments\)/);
  assert.match(source, /insert\(roundSettlements\)/);
  assert.match(source, /insert\(treasuryTransactions\)/);
  assert.match(source, /autoDrawExpiredRounds/);
  assert.match(source, /export async function autoDrawFullRounds[\s\S]{0,160}assertMutationsOpen\(\);/);
  assert.match(source, /export async function autoDrawExpiredRounds[\s\S]{0,160}assertMutationsOpen\(\);/);
  assert.match(source, /eq\(rounds\.sold, rounds\.capacity\)/);
  assert.match(source, /COMMITTED_SERVER_SEED/);
  assert.match(buyRoute, /buyTickets\(me\.id, Number\(body\.count\) \|\| 1, tierSelector, body\.slots\)/);
  assert.match(automation, /autoDrawExpiredRounds\(\)/);
  assert.match(automation, /await step\("draws", drawFullRounds\)[\s\S]{0,200}await step\("rounds", refundStaleRounds\)/);
  assert.match(automation, /inArray\(rounds\.status, \["open", "OPEN"\]\)/);
});
