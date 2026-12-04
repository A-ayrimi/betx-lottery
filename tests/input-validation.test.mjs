import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import bs58 from "bs58";
import { ValidationError } from "../src/lib/errors.ts";
import { isValidSolanaAddress, isValidSolanaTxSignature } from "../src/lib/solanaValidation.ts";
import {
  adminAutomationSchema,
  adminRoundOpenSchema,
  parseInput,
  positiveIdParamSchema,
  ticketPurchaseSchema,
  walletVerifySchema,
  wheelProofSchema,
  wheelSpinSchema,
} from "../src/lib/validation.ts";

const validAddress = bs58.encode(new Uint8Array(32).fill(7));
const validSignature = bs58.encode(new Uint8Array(64).fill(9));
const validSeed = "ab".repeat(32);
const validNonce = "a".repeat(32);
const validKey = "123e4567-e89b-42d3-a456-426614174000";

test("shared parser fails closed with a localized-safe validation error", () => {
  assert.equal(parseInput(positiveIdParamSchema, { id: "42" }).id, 42);
  assert.throws(
    () => parseInput(positiveIdParamSchema, { id: "0" }),
    (error) => error instanceof ValidationError && error.status === 400,
  );
  assert.throws(
    () => parseInput(positiveIdParamSchema, { id: "42", extra: true }),
    ValidationError,
  );
});

test("ticket and round selectors require exactly one tier selector", () => {
  assert.deepEqual(parseInput(ticketPurchaseSchema, { tierId: 3, count: 2 }), {
    tierId: 3,
    count: 2,
  });
  assert.deepEqual(parseInput(ticketPurchaseSchema, { tierCode: "GOLD", count: 3, slots: [2, 7, 11] }), {
    tierCode: "GOLD",
    count: 3,
    slots: [2, 7, 11],
  });
  assert.equal(parseInput(ticketPurchaseSchema, { tierCode: "SILVER" }).count, 1);
  for (const body of [
    { count: 1 },
    { tierId: 3, tierCode: "SILVER" },
    { tierId: 0 },
    { tierCode: "" },
    { tierId: 3, count: 0 },
    { tierId: 3, count: 1.5 },
    { tierId: 3, count: 2, slots: [1] },
    { tierId: 3, count: 2, slots: [1, 1] },
    { tierId: 3, count: 11, slots: Array.from({ length: 11 }, (_, index) => index + 1) },
  ]) {
    assert.throws(() => parseInput(ticketPurchaseSchema, body), ValidationError);
  }
  assert.throws(
    () => parseInput(adminRoundOpenSchema, { tierId: 1, unexpected: true }),
    ValidationError,
  );
});

test("wheel inputs reject invalid proof material and replay keys", () => {
  assert.equal(
    parseInput(wheelSpinSchema, {
      idempotencyKey: validKey,
      commitmentId: 7,
      clientSeed: "client-seed-1",
    }).commitmentId,
    7,
  );
  for (const body of [
    { idempotencyKey: "not-a-uuid", commitmentId: 7, clientSeed: "client-seed-1" },
    { idempotencyKey: validKey, commitmentId: 0, clientSeed: "client-seed-1" },
    { idempotencyKey: validKey, commitmentId: 7, clientSeed: "!" },
  ]) {
    assert.throws(() => parseInput(wheelSpinSchema, body), ValidationError);
  }

  const proof = {
    profitCents: 25,
    serverSeed: validSeed,
    clientSeed: "client-seed-1",
    nonce: validNonce,
  };
  assert.equal(parseInput(wheelProofSchema, proof).profitCents, 25);
  assert.throws(
    () => parseInput(wheelProofSchema, { ...proof, serverSeed: "xyz" }),
    ValidationError,
  );
  assert.throws(
    () => parseInput(wheelProofSchema, { ...proof, profitCents: 1.5 }),
    ValidationError,
  );
});

test("wallet validators remain client-safe and reject malformed credentials", () => {
  assert.equal(isValidSolanaAddress(validAddress), true);
  assert.equal(isValidSolanaAddress("not-an-address"), false);
  assert.equal(isValidSolanaTxSignature(validSignature), true);
  assert.equal(isValidSolanaTxSignature("a".repeat(64)), false);

  assert.equal(
    parseInput(walletVerifySchema, {
      nonce: validNonce,
      signature: validSignature,
      acceptTerms: true,
    }).acceptTerms,
    true,
  );
  assert.throws(
    () => parseInput(walletVerifySchema, {
      nonce: validNonce,
      signature: "bad-signature",
      acceptTerms: true,
    }),
    ValidationError,
  );
});

test("automation actions and route guards fail closed", async () => {
  assert.equal(parseInput(adminAutomationSchema, { action: "run" }).action, "run");
  assert.equal(parseInput(adminAutomationSchema, { action: "evaluate" }).action, "evaluate");
  assert.throws(
    () => parseInput(adminAutomationSchema, { action: "delete" }),
    ValidationError,
  );

  const nextConfig = await readFile(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(nextConfig, /Cross-Origin-Opener-Policy/);
  assert.match(nextConfig, /Cross-Origin-Resource-Policy/);
  assert.match(nextConfig, /X-Permitted-Cross-Domain-Policies/);
  assert.match(nextConfig, /source: "\/api\/:path\*"[\s\S]{0,80}value: "no-store"/);
  assert.match(nextConfig, /frame-ancestors \$\{frameAncestors\}/);
  assert.match(nextConfig, /object-src 'none'/);

  const walletProvider = await readFile(
    new URL("../src/components/WalletProvider.tsx", import.meta.url),
    "utf8",
  );
  assert.match(walletProvider, /from "@\/lib\/solanaValidation"/);
  assert.doesNotMatch(walletProvider, /from "@\/lib\/solana"/);

  const validator = await readFile(
    new URL("../src/lib/solanaValidation.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(validator, /process\.env/);

  const automation = await readFile(
    new URL("../src/lib/automation.ts", import.meta.url),
    "utf8",
  );
  assert.match(automation, /automationTriggerSchema/);
  assert.match(automation, /AUTOMATION_MIN_INTERVAL_MS/);
  assert.match(automation, /reason: "recent"/);
  assert.match(automation, /\} finally \{/);

  const adminRoute = await readFile(
    new URL("../src/app/api/admin/automation/route.ts", import.meta.url),
    "utf8",
  );
  const cronRoute = await readFile(
    new URL("../src/app/api/cron/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(adminRoute, /rateLimit\("automation-admin"/);
  assert.match(cronRoute, /rateLimit\("automation-cron"/);
});
