import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  WHEEL_SECTORS,
  WHEEL_TOTAL_WEIGHT,
  wheelProbabilitiesByPrize,
} from "../src/lib/wheel.ts";
import {
  WHEEL_MAX_CENTS,
  createWheelSpinIdempotencyKey,
  formatWheelMoney,
  isValidWheelIdempotencyKey,
  parseWheelMoneyToCents,
  resolveWheelPayout,
  scopeWheelSpinIdempotencyKey,
  wheelLedgerReference,
  wheelLedgerReferenceForKey,
  wheelLedgerTransactionKey,
  wheelSurplusCents,
} from "../src/lib/wheelFinance.ts";

async function read(relative) {
  return readFile(new URL(relative, import.meta.url), "utf8");
}

test("wheel prizes use exact configured cents", () => {
  const uniqueCents = Array.from(new Set(WHEEL_SECTORS.map((sector) => sector.valueCents))).sort((a, b) => a - b);
  assert.deepEqual(uniqueCents, [5, 10, 25, 50, 100]);
  for (const sector of WHEEL_SECTORS) {
    assert.equal(sector.value, sector.valueCents / 100);
    assert.equal(parseWheelMoneyToCents(formatWheelMoney(sector.valueCents)), sector.valueCents);
  }
});

test("cash payouts require surplus above the locked vault floor", () => {
  assert.equal(wheelSurplusCents(2000, 2000), 0);
  assert.equal(wheelSurplusCents(2250, 2000), 250);
  assert.deepEqual(resolveWheelPayout(100, 250), { kind: "cash", cashCents: 100, bonusSpins: 0 });
  assert.deepEqual(resolveWheelPayout(100, 99), { kind: "loyalty", cashCents: 0, bonusSpins: 1 });
  assert.deepEqual(resolveWheelPayout(0, 500), { kind: "loyalty", cashCents: 0, bonusSpins: 1 });
});

test("wheel budget debit and reward credit balance exactly for every prize", () => {
  for (const cents of [5, 10, 25, 50, 100]) {
    const credit = formatWheelMoney(cents);
    const debit = formatWheelMoney(-cents);
    assert.equal(parseWheelMoneyToCents(credit), cents);
    assert.equal(parseWheelMoneyToCents(debit), -cents);
    assert.equal(parseWheelMoneyToCents(credit) + parseWheelMoneyToCents(debit), 0);
  }
});

test("repeated reward calculations do not drift", () => {
  for (let i = 0; i < 1000; i += 1) {
    assert.equal(formatWheelMoney(parseWheelMoneyToCents("0.25")), "0.25");
    assert.equal(formatWheelMoney(parseWheelMoneyToCents("-0.25")), "-0.25");
  }
});

test("invalid monetary amounts are rejected", () => {
  for (const value of ["0.001", "1.234", "abc", "", null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => parseWheelMoneyToCents(value));
  }
  assert.throws(() => parseWheelMoneyToCents(String(WHEEL_MAX_CENTS + 1)));
  assert.throws(() => parseWheelMoneyToCents(-WHEEL_MAX_CENTS - 1));
});

test("maximum configured reward stays within numeric bounds", () => {
  const maximum = Math.max(...WHEEL_SECTORS.map((sector) => sector.valueCents));
  assert.equal(maximum, 100);
  assert.ok(maximum < WHEEL_MAX_CENTS);
  assert.equal(formatWheelMoney(maximum), "1.00");
});

test("every published prize amount converts to exact cents without drift", () => {
  const amounts = [
    ["0.05", 5],
    ["0.10", 10],
    ["0.25", 25],
    ["0.50", 50],
    ["1.00", 100],
  ];
  for (const [amount, cents] of amounts) {
    assert.equal(parseWheelMoneyToCents(amount), cents);
    assert.equal(formatWheelMoney(cents), amount);
    assert.equal(parseWheelMoneyToCents(formatWheelMoney(cents)), cents);
    assert.equal(parseWheelMoneyToCents(`-${amount}`), -cents);
    assert.equal(parseWheelMoneyToCents(amount) + parseWheelMoneyToCents(`-${amount}`), 0);
  }
});

test("monetary parsing rejects invalid precision, underflow and overflow", () => {
  for (const value of ["0.001", "1.234", "1e2", "-", "+0.05", "  ", 0.005, 1.001, -0.001]) {
    assert.throws(() => parseWheelMoneyToCents(value), undefined, String(value));
  }
  assert.equal(parseWheelMoneyToCents("0"), 0);
  assert.equal(parseWheelMoneyToCents("-0.00"), 0);
  assert.throws(() => parseWheelMoneyToCents(String(WHEEL_MAX_CENTS + 1)));
  assert.throws(() => parseWheelMoneyToCents(-WHEEL_MAX_CENTS - 1));
  assert.throws(() => formatWheelMoney(WHEEL_MAX_CENTS + 1));
  assert.throws(() => formatWheelMoney(-WHEEL_MAX_CENTS - 1));
});

test("wheel probabilities use exact integer weights", () => {
  assert.equal(WHEEL_TOTAL_WEIGHT, 212);
  const probabilities = wheelProbabilitiesByPrize();
  assert.deepEqual(
    probabilities.map((item) => item.valueCents),
    [5, 10, 25, 50, 100],
  );
  assert.deepEqual(
    probabilities.map((item) => item.numerator),
    [81, 72, 43, 14, 2],
  );
  assert.equal(
    probabilities.reduce((total, item) => total + item.numerator, 0),
    WHEEL_TOTAL_WEIGHT,
  );
  for (const item of probabilities) {
    assert.equal(item.denominator, WHEEL_TOTAL_WEIGHT);
    assert.equal(item.weight, item.numerator);
  }
});

test("idempotency keys and ledger references are stable", () => {
  const key = createWheelSpinIdempotencyKey();
  assert.equal(isValidWheelIdempotencyKey(key), true);
  assert.equal(isValidWheelIdempotencyKey("not-a-uuid"), false);

  const rewardKey = wheelLedgerTransactionKey(42, "reward-credit");
  const debitKey = wheelLedgerTransactionKey(42, "wheel-budget-debit");
  const loyaltyKey = wheelLedgerTransactionKey(42, "loyalty-credit");
  assert.equal(rewardKey, "wheel-spin:42:reward-credit");
  assert.equal(debitKey, "wheel-spin:42:wheel-budget-debit");
  assert.equal(loyaltyKey, "wheel-spin:42:loyalty-credit");
  assert.notEqual(rewardKey, debitKey);
  assert.notEqual(debitKey, loyaltyKey);
  assert.equal(wheelLedgerReference(42, "reward-credit"), wheelLedgerReference(42, "reward-credit"));
  assert.notEqual(wheelLedgerReference(42, "reward-credit"), wheelLedgerReference(42, "wheel-budget-debit"));
  assert.equal(wheelLedgerReferenceForKey("referral-purchase:1:WALLET"), wheelLedgerReferenceForKey("referral-purchase:1:WALLET"));
});

test("wheel idempotency keys are bound to the authenticated user", () => {
  const key = createWheelSpinIdempotencyKey();
  const scoped = scopeWheelSpinIdempotencyKey(42, key);
  assert.equal(scopeWheelSpinIdempotencyKey(42, key), scoped);
  assert.notEqual(scopeWheelSpinIdempotencyKey(43, key), scoped);
  assert.match(scoped, /^wheel-user:42:[0-9a-f-]{36}$/i);
  assert.throws(() => scopeWheelSpinIdempotencyKey(0, key));
  assert.throws(() => scopeWheelSpinIdempotencyKey(42, "not-a-uuid"));
});

test("schema and migration prepare spin uniqueness", async () => {
  const schema = await read("../src/db/schema.ts");
  const migration = await read("../supabase/migrations/20261129_wheel1_spin_security.sql");
  const sql = await read("../supabase/schema.sql");

  for (const source of [schema, migration, sql]) {
    assert.match(source, /wheel_spins_idempotency_key_unique/);
    assert.match(source, /wheel_spins_welcome_user_unique/);
    assert.match(source, /wheel_spins_referral_event_unique/);
  }
  assert.match(schema, /spinType: text\("spin_type"\)/);
  assert.match(schema, /sourceLedgerId: integer\("source_ledger_id"\)/);
  assert.match(migration, /duplicate welcome wheel spins detected/);
  assert.match(migration, /duplicate referral wheel rewards detected/);
  assert.doesNotMatch(migration, /DELETE FROM|UPDATE "wheel_spins"/);
});

test("database constraints preserve legitimate spin types and historical rows", async () => {
  const migration = await read("../supabase/migrations/20261129_wheel1_spin_security.sql");
  const sql = await read("../supabase/schema.sql");

  for (const source of [migration, sql]) {
    const flat = source.replace(/\s+/g, " ");
    assert.match(flat, /UNIQUE INDEX[^"]*"wheel_spins_idempotency_key_unique"/);
    assert.match(flat, /UNIQUE INDEX[^"]*"wheel_spins_welcome_user_unique".*?\("user_id"\).*?"spin_type" = 'welcome'/);
    assert.match(flat, /UNIQUE INDEX[^"]*"wheel_spins_referral_event_unique".*?\("source_ledger_id"\).*?"spin_type" = 'referral'/);
    assert.doesNotMatch(flat, /TRUNCATE[^"]*wheel_spins|DROP TABLE[^"]*wheel_spins/);
  }
  assert.match(migration, /duplicate wheel idempotency keys detected/);
  assert.doesNotMatch(migration, /DELETE FROM|UPDATE "wheel_spins"/);
});

test("financial references are unique and settlement stays atomic", async () => {
  const schema = await read("../src/db/schema.ts");
  const store = await read("../src/lib/store.ts");

  assert.match(schema, /uniqueIndex\("ledger_reference_unique"\)\.on\(t\.reference\)/);
  assert.match(schema, /uniqueIndex\("ledger_transaction_key_unique"\)\.on\(t\.transactionKey\)/);
  assert.match(store, /return db\.transaction\(async \(tx\) =>/);
  assert.match(store, /wheelLedgerTransactionKey\(spin\.id, "reward-credit"\)/);
  assert.match(store, /wheelLedgerTransactionKey\(spin\.id, "wheel-budget-debit"\)/);
  assert.match(store, /wheelLedgerTransactionKey\(spin\.id, "loyalty-credit"\)/);
  assert.doesNotMatch(store, /wheelLedgerTransactionKey\(spin\.id, "vault-debit"\)/);
  assert.match(store, /growthBalance: sql`GREATEST\(0, \$\{vault\.growthBalance\} - \$\{prizeAmount\}\)`/);
  assert.doesNotMatch(store, /balance: sql`GREATEST\(\$\{v\.initialCapital\}, \$\{v\.balance\} - \$\{prizeAmount\}\)`/);
  assert.doesNotMatch(store, /type: "spin",[\s\S]{0,240}reference: randomUUID\(\)/);
});

test("spin flow persists server result and replays idempotent requests", async () => {
  const store = await read("../src/lib/store.ts");
  const route = await read("../src/app/api/wheel/spin/route.ts");

  assert.match(store, /export async function spinWheel\(\s*userId: number,\s*idempotencyKey: string,\s*fairness: WheelSpinFairnessInput,/);
  assert.match(store, /const scopedKey = scopeWheelSpinIdempotencyKey\(userId, idempotencyKey\)/);
  assert.match(store, /const loadReplay = async/);
  assert.match(store, /eq\(wheelSpins\.userId, userId\)/);
  assert.match(store, /const replayedAfterLock = await loadReplay\(\)/);
  assert.match(store, /db\.transaction\(async \(tx\) =>/);
  assert.match(store, /onConflictDoNothing\(\{ target: wheelSpins\.idempotencyKey \}\)/);
  assert.match(store, /sectorIndex: index/);
  assert.match(store, /spinType: kind/);
  assert.match(store, /sourceLedgerId/);
  assert.match(store, /wheelLedgerReference\(spin\.id, "reward-credit"\)/);
  assert.match(store, /wheelLedgerReference\(spin\.id, "wheel-budget-debit"\)/);
  assert.match(store, /wheelLedgerReference\(spin\.id, "loyalty-credit"\)/);
  assert.doesNotMatch(store, /type: "spin",[\s\S]{0,240}reference: randomUUID\(\)/);
  assert.match(store, /wheelLedgerReferenceForKey\(unlockKey\)/);

  assert.match(route, /const idempotencyKey = typeof rawKey === "string" \? rawKey\.trim\(\) : rawKey/);
  assert.match(route, /if \(!config\.live && !databaseTestMode\)/);
  assert.match(route, /spinWheel\(me\.id, idempotencyKey, fairness\)/);
  assert.doesNotMatch(route, /body\?\.prize|body\?\.index/);
});

test("migration validation queries are prepared", async () => {
  const validation = await read("../supabase/wheel1_validation.sql");
  for (const label of [
    "duplicate_idempotency_keys",
    "duplicate_welcome_spins",
    "duplicate_referral_events",
    "legacy_untyped_spins",
    "legacy_missing_sector_index",
    "reward_without_deterministic_key",
    "vault_debit_without_deterministic_key",
    "expected_financial_indexes",
    "expected_indexes",
    "expected_foreign_key",
    "welcome_index_definition",
    "referral_index_definition",
  ]) {
    assert.match(validation, new RegExp(label));
  }
});

test("wheel discloses exact odds and exposes an independent fairness proof", async () => {
  const wheel = await read("../src/components/Wheel.tsx");
  const spinRoute = await read("../src/app/api/wheel/spin/route.ts");
  const commitRoute = await read("../src/app/api/wheel/commit/route.ts");
  const verifyRoute = await read("../src/app/api/wheel/verify/route.ts");
  const en = await read("../src/i18n/dictionaries/en.ts");

  assert.match(wheel, /wheelProbabilitiesByPrize/);
  assert.match(wheel, /oddsKicker/);
  assert.match(wheel, /toFixed\(2\)/);
  assert.match(wheel, /commitWheelSpin/);
  assert.match(wheel, /\/api\/wheel\/verify/);
  assert.match(wheel, /fairVerified/);
  assert.match(spinRoute, /commitmentId/);
  assert.match(spinRoute, /clientSeed/);
  assert.match(commitRoute, /createWheelSpinCommitment/);
  assert.match(verifyRoute, /verifyWheelProof/);
  assert.match(en, /oddsTitle/);
  assert.match(en, /fairBody/);

  const copyFiles = [
    "../src/app/layout.tsx",
    "../src/app/manifest.ts",
    "../src/i18n/legal.ts",
    "../src/i18n/bot.ts",
    "../src/i18n/dictionaries/en.ts",
    "../src/i18n/dictionaries/ar.ts",
    "../src/i18n/dictionaries/es.ts",
    "../src/i18n/dictionaries/fa.ts",
    "../src/i18n/dictionaries/ru.ts",
    "../src/i18n/dictionaries/tr.ts",
  ];
  for (const file of copyFiles) {
    const source = await read(file);
    assert.doesNotMatch(source, /daily wheel/i, file);
    assert.doesNotMatch(source, /every 24 hours/i, file);
  }
});
