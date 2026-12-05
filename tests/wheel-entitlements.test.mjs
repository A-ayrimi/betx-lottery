import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  bindWalletReferral,
  consumeSpin,
  creditReferralPurchase,
  emptyWheelSpinLedger,
  spinKind,
  spinQuotaFor,
  walletReferralCode,
  walletReferralUrl,
} from "../src/lib/wheelSpinRules.ts";

async function read(relative) {
  return readFile(new URL(relative, import.meta.url), "utf8");
}

test("wallet referral codes are deterministic and distinct", () => {
  const inviter = "SOL_INVITER_1111";
  const referred = "SOL_REFERRED_2222";

  assert.equal(walletReferralCode(inviter), walletReferralCode(inviter));
  assert.notEqual(walletReferralCode(inviter), walletReferralCode(referred));
  assert.match(walletReferralCode(inviter), /^BTX[A-Z0-9]{12}$/);
  assert.equal(
    walletReferralUrl(walletReferralCode(inviter), "https://betx.example/"),
    `https://betx.example/?ref=${walletReferralCode(inviter)}`,
  );
});

test("wallet referral binding blocks self-referral and duplicate inviters", () => {
  const inviter = "SOL_INVITER_1111";
  const other = "SOL_OTHER_3333";
  const referred = "SOL_REFERRED_2222";

  assert.deepEqual(bindWalletReferral(emptyWheelSpinLedger(), inviter, inviter), {
    ok: false,
    reason: "self-referral",
  });

  const first = bindWalletReferral(emptyWheelSpinLedger(), inviter, referred);
  assert.equal(first.ok, true);
  if (!first.ok) return;

  const duplicate = bindWalletReferral(first.ledger, inviter, referred);
  assert.equal(duplicate.ok, true);
  if (!duplicate.ok) return;
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.code, first.code);

  assert.deepEqual(bindWalletReferral(first.ledger, other, referred), {
    ok: false,
    reason: "already-referred",
  });
});

test("welcome spin is one-time and referral purchases unlock exactly one spin", () => {
  const inviter = "SOL_INVITER_1111";
  const referred = "SOL_REFERRED_2222";

  assert.equal(spinKind(false, 0), "welcome");
  assert.equal(spinKind(true, 0), null);
  assert.equal(spinKind(true, 1), "referral");

  const bound = bindWalletReferral(emptyWheelSpinLedger(), inviter, referred);
  assert.equal(bound.ok, true);
  if (!bound.ok) return;

  const credited = creditReferralPurchase(bound.ledger, referred);
  assert.equal(credited.ok, true);
  if (!credited.ok) return;
  assert.equal(credited.inviterWallet, inviter);

  assert.equal(spinQuotaFor(credited.ledger, inviter).referralUnlocks, 1);

  const welcome = consumeSpin(credited.ledger, inviter);
  assert.equal(welcome.ok, true);
  if (!welcome.ok) return;
  assert.equal(welcome.kind, "welcome");
  assert.equal(spinQuotaFor(welcome.ledger, inviter).kind, "referral");

  assert.deepEqual(creditReferralPurchase(welcome.ledger, referred), {
    ok: false,
    reason: "already-credited",
  });

  const referral = consumeSpin(welcome.ledger, inviter);
  assert.equal(referral.ok, true);
  if (!referral.ok) return;
  assert.equal(referral.kind, "referral");

  assert.deepEqual(consumeSpin(referral.ledger, inviter), { ok: false, reason: "locked" });
});

test("server wheel flow is wallet-scoped and referral credits are deduplicated", async () => {
  const store = await read("../src/lib/store.ts");
  assert.match(store, /const kind = spinKind\(!welcomeAvailable, me\.bonusSpins\)/);
  assert.match(store, /if \(!kind\) throw new UserError\("spinLocked", 429\)/);
  assert.match(store, /walletAddress: me\.walletAddress/);
  assert.match(store, /welcomeSpinUsed = Boolean\(last\)/);
  assert.match(store, /referralSpinUnlocks: Math\.max\(0, me\.bonusSpins\)/);
  assert.match(store, /if \(me\.referredBy && me\.walletAddress\)/);
  assert.match(store, /referral-purchase:\$\{inviter\.id\}:\$\{me\.walletAddress\}/);
  assert.match(store, /onConflictDoNothing\(\)/);
  assert.doesNotMatch(store, /firstGoldenTicket/);

  const verify = await read("../src/app/api/wallet/verify/route.ts");
  assert.match(verify, /walletReferralCode\(address\)/);
  assert.match(verify, /set\(\{ referredBy: null, referrerUserId: null \}\)/);
  assert.doesNotMatch(verify, /makeReferralCode\(/);

  const schema = await read("../src/db/schema.ts");
  assert.match(schema, /walletAddress: text\("wallet_address"\)/);

  const sql = await read("../supabase/schema.sql");
  assert.match(sql, /"wallet_address" text/);

  const migration = await read("../supabase/migrations/20261129_wheel_wallet_entitlements.sql");
  assert.match(migration, /ADD COLUMN IF NOT EXISTS "wallet_address" text/);
});
