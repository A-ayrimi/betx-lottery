import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { config } from "../src/lib/config.ts";

test("VAULT_INITIAL accepts valid positive decimal values within bounds", () => {
  const prev = process.env.VAULT_INITIAL;
  try {
    process.env.VAULT_INITIAL = "1000";
    assert.equal(config.vaultInitial, 1000);

    process.env.VAULT_INITIAL = " 2500.50 ";
    assert.equal(config.vaultInitial, 2500.5);

    process.env.VAULT_INITIAL = "100000000";
    assert.equal(config.vaultInitial, 100_000_000);
  } finally {
    if (prev === undefined) delete process.env.VAULT_INITIAL;
    else process.env.VAULT_INITIAL = prev;
  }
});

test("VAULT_INITIAL rejects malformed, negative, zero, excess precision, and oversized values", () => {
  const prev = process.env.VAULT_INITIAL;
  const invalidValues = [
    "",
    "   ",
    "0",
    "-100",
    "NaN",
    "Infinity",
    "10.123",
    "100000000.01",
    "1e30",
    "abc",
  ];
  try {
    for (const val of invalidValues) {
      process.env.VAULT_INITIAL = val;
      assert.throws(
        () => config.vaultInitial,
        /VAULT_INITIAL must be explicitly configured/,
        `Expected ${JSON.stringify(val)} to throw`,
      );
    }
  } finally {
    if (prev === undefined) delete process.env.VAULT_INITIAL;
    else process.env.VAULT_INITIAL = prev;
  }
});

test("POST /api/tickets/buy public response excludes sensitive admin and winner wallet fields", () => {
  const routePath = path.join(process.cwd(), "src/app/api/tickets/buy/route.ts");
  const source = fs.readFileSync(routePath, "utf8");

  for (const forbidden of [
    "adminGrossRevenue",
    "adminWallet",
    "winnerWalletAddress",
    "winnerAccount",
  ]) {
    assert.equal(
      source.includes(forbidden),
      false,
      `POST /api/tickets/buy must not expose ${forbidden}`,
    );
  }
  assert.match(source, /:\s*null,/);
});
