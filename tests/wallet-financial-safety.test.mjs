import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function read(path) {
  return readFile(new URL(path, import.meta.url), "utf8");
}

test("verified deposits remain deferred and discoverable until credited", async () => {
  const store = await read("../src/lib/store.ts");
  const reservations = await read("../src/lib/depositReservations.ts");
  const automation = await read("../src/lib/automation.ts");
  const recovery = await read("../src/lib/solanaDeposits.ts");

  assert.match(store, /if \(dep\.credited\) return \{ alreadyCredited: true/);
  assert.match(store, /transactionKey: `deposit:\$\{dep\.id\}:credit`/);
  assert.match(store, /deferSolanaDepositCredit\(\s*database,\s*depositId/);
  assert.match(reservations, /status: reason === "daily_limit" \? "credit_deferred_limit" : "credit_deferred"/);
  assert.match(reservations, /"credit_deferred_limit"/);
  assert.match(automation, /eq\(deposits\.credited, false\)/);
  assert.match(automation, /RECOVERABLE_SOLANA_DEPOSIT_STATUSES/);
  assert.match(recovery, /verifiedBefore/);
});

test("signed deposit identity is stored before broadcast and uncertain outcomes stay recoverable", async () => {
  const route = await read("../src/app/api/wallet/deposit/route.ts");
  const submitStart = route.indexOf('if (body.step === "submit")');
  const submit = route.slice(
    submitStart,
    route.indexOf('\n    throw new UserError("txMismatch");', submitStart),
  );
  assert.ok(submit.indexOf("getSolanaSignedTransactionSignature") < submit.indexOf("await broadcast("));
  assert.ok(submit.indexOf("txHash: txid") < submit.indexOf("await broadcast("));
  assert.match(submit, /status: "confirming"/);
  assert.match(submit, /broadcastPending: true/);
  assert.doesNotMatch(submit, /set\(\{ status: "failed"/);
});

test("withdrawals reserve their exact signed transaction before broadcast", async () => {
  const route = await read("../src/app/api/admin/withdrawals/pay/route.ts");
  const reservation = await read("../src/lib/withdrawalReservation.ts");
  const store = await read("../src/lib/store.ts");
  const reconcile = route.slice(
    route.indexOf('if (body.step === "reconcile")'),
    route.indexOf('if (w.status !== "pending")'),
  );
  const submitStart = route.indexOf('if (body.step === "submit")');
  const submit = route.slice(
    submitStart,
    route.indexOf('\n    throw new UserError("txMismatch");', submitStart),
  );

  assert.match(reservation, /eq\(withdrawals\.status, "pending"\)/);
  assert.match(reservation, /set\(\{ status: "processing", txHash \}\)/);
  assert.ok(submit.indexOf("claimWithdrawalForBroadcast") < submit.indexOf("await broadcast("));
  assert.match(store, /pending\.status !== "processing" \|\| pending\.txHash !== clean/);
  assert.match(reconcile, /processWithdrawal\([\s\S]*w\.txHash/);
  assert.doesNotMatch(reconcile, /broadcast\(/);
});

test("self-exclusion still blocks new deposit initiation but not verified deposit credit", async () => {
  const route = await read("../src/app/api/wallet/deposit/route.ts");
  const store = await read("../src/lib/store.ts");
  const build = route.slice(
    route.indexOf('if (body.step === "build")'),
    route.indexOf('if (body.step === "submit")'),
  );
  const credit = store.slice(
    store.indexOf("export async function creditDeposit("),
    store.indexOf("/* ------------------------------------------------------------ withdrawals */"),
  );

  assert.match(build, /assertCanPlay\(me\)/);
  assert.doesNotMatch(credit, /assertCanPlay/);
});

test("payment-disabled and admin-authorization gates remain in place", async () => {
  const config = await read("../src/lib/config.ts");
  const payout = await read("../src/app/api/admin/withdrawals/pay/route.ts");
  const claim = await read("../src/app/api/wallet/claim/route.ts");

  assert.match(config, /paymentsEnabled: false/);
  assert.match(payout, /requireAdminRole\(req, \["ADMIN"\]\)/);
  assert.match(payout, /assertLegacyPermission\(auth\.role, "reconciliation:write"\)/);
  assert.match(payout, /if \(!publicConfig\(\)\.paymentsEnabled\)/);
  assert.match(claim, /if \(!publicConfig\(\)\.paymentsEnabled\)/);
});
