import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  createWheelServerSeed,
  createWheelSpinNonce,
  resolveWheelOutcome,
  verifyWheelProof,
  wheelServerSeedCommitment,
} from "../src/lib/wheelFairness.ts";

const databaseUrl = process.env.BETX_TEST_DATABASE_URL;
const safeDatabaseTarget = (() => {
  if (!databaseUrl) return false;
  const url = new URL(databaseUrl);
  const name = url.pathname.replace(/^\/+/, "");
  return (
    ["localhost", "127.0.0.1", "::1"].includes(url.hostname.toLowerCase()) &&
    /^betx_[a-z0-9_]*test$/i.test(name)
  );
})();

const duplicateCode = (error) => error?.code === "23505";
const foreignKeyCode = (error) => error?.code === "23503";
const checkCode = (error) => error?.code === "23514";

test(
  "wheel WHEEL-2 fairness schema survives migrations and enforces spin integrity",
  { skip: !databaseUrl ? "Set BETX_TEST_DATABASE_URL to an isolated localhost betx_*test database." : false },
  async () => {
    assert.equal(safeDatabaseTarget, true, "Integration tests accept only a localhost betx_*test database.");

    const { Pool } = await import("pg");
    const adminPool = new Pool({ connectionString: databaseUrl, max: 1 });
    const schemaName = `betx_wheel2_${randomUUID().replaceAll("-", "")}`;
    let pool;

    try {
      await adminPool.query(`CREATE SCHEMA "${schemaName}"`);
      pool = new Pool({
        connectionString: databaseUrl,
        max: 5,
        options: `-c search_path=${schemaName}`,
      });

      const schemaSql = await readFile(new URL("../supabase/schema.sql", import.meta.url), "utf8");
      await pool.query(schemaSql);

      const migrationNames = [
        "20261129_wheel1_spin_security.sql",
        "20261129_wheel_wallet_entitlements.sql",
        "20261129_wheel2_provably_fair.sql",
      ];
      for (const name of migrationNames) {
        const sql = await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8");
        await pool.query(sql);
        await pool.query(sql);
      }

      const user = (
        await pool.query(
          "INSERT INTO users (username, display_name, referral_code, wallet_address) VALUES ($1, $2, $3, $4) RETURNING id",
          [`wheel2-${randomUUID()}`, "Wheel2 User", randomUUID(), "TestWalletAddress111111111111111111111111111"],
        )
      ).rows[0];
      assert.ok(user.id);

      const serverSeed = createWheelServerSeed();
      const nonce = createWheelSpinNonce();
      const commitment = wheelServerSeedCommitment(serverSeed);
      const committed = (
        await pool.query(
          `
            INSERT INTO wheel_spin_commitments (
              user_id, nonce, server_seed, server_seed_hash, expires_at
            ) VALUES ($1, $2, $3, $4, now() + interval '10 minutes') RETURNING id, status
          `,
          [user.id, nonce, serverSeed, commitment],
        )
      ).rows[0];
      assert.equal(committed.status, "COMMITTED");

      const clientSeed = "client-seed-123";
      const profitCents = 100_000;
      const outcome = resolveWheelOutcome(serverSeed, clientSeed, nonce, profitCents);
      const spin = (
        await pool.query(
          `
            INSERT INTO wheel_spins (
              user_id, wallet_address, prize, sector_index, spin_type, idempotency_key,
              server_seed, server_seed_hash, client_seed, spin_nonce, profit_cents_at_spin
            ) VALUES ($1, $2, $3, $4, 'welcome', $5, $6, $7, $8, $9, $10) RETURNING id
          `,
          [
            user.id,
            "TestWalletAddress111111111111111111111111111",
            String(outcome.prizeCents / 100),
            outcome.index,
            `wheel2:${randomUUID()}`,
            serverSeed,
            commitment,
            clientSeed,
            nonce,
            profitCents,
          ],
        )
      ).rows[0];
      assert.ok(spin.id);

      await pool.query(
        "UPDATE wheel_spin_commitments SET status = 'USED', client_seed = $1, used_spin_id = $2 WHERE id = $3",
        [clientSeed, spin.id, committed.id],
      );

      const stored = (
        await pool.query(
          `
            SELECT server_seed, server_seed_hash, client_seed, spin_nonce, profit_cents_at_spin,
                   sector_index, prize::text
            FROM wheel_spins WHERE id = $1
          `,
          [spin.id],
        )
      ).rows[0];
      const recomputed = resolveWheelOutcome(
        stored.server_seed,
        stored.client_seed,
        stored.spin_nonce,
        stored.profit_cents_at_spin,
      );
      assert.equal(stored.server_seed_hash, recomputed.commitment);
      assert.equal(stored.sector_index, recomputed.index);
      assert.equal(Number(stored.prize), recomputed.prizeCents / 100);
      assert.equal(
        verifyWheelProof({
          serverSeed: stored.server_seed,
          clientSeed: stored.client_seed,
          nonce: stored.spin_nonce,
          profitCents: stored.profit_cents_at_spin,
          index: stored.sector_index,
          prizeCents: recomputed.prizeCents,
        }).ok,
        true,
      );

      const duplicateKey = `wheel2:${randomUUID()}`;
      await pool.query(
        "INSERT INTO wheel_spins (user_id, prize, sector_index, spin_type, idempotency_key) VALUES ($1, 0, 0, 'referral', $2)",
        [user.id, duplicateKey],
      );
      await assert.rejects(
        pool.query(
          "INSERT INTO wheel_spins (user_id, prize, sector_index, spin_type, idempotency_key) VALUES ($1, 0, 0, 'referral', $2)",
          [user.id, duplicateKey],
        ),
        duplicateCode,
        "An idempotency key must be single-use.",
      );

      await assert.rejects(
        pool.query(
          `
            INSERT INTO wheel_spins (user_id, prize, sector_index, spin_type, idempotency_key)
            VALUES ($1, 0, 0, 'welcome', $2)
          `,
          [user.id, `wheel2:${randomUUID()}`],
        ),
        duplicateCode,
        "A wallet must not receive two welcome spins.",
      );

      await assert.rejects(
        pool.query(
          `
            INSERT INTO wheel_spins (user_id, prize, sector_index, spin_nonce)
            VALUES ($1, 0, 0, $2)
          `,
          [user.id, nonce],
        ),
        duplicateCode,
        "A spin nonce must be used at most once.",
      );

      await assert.rejects(
        pool.query(
          `
            INSERT INTO wheel_spin_commitments (user_id, nonce, server_seed, server_seed_hash, expires_at)
            VALUES ($1, $2, $3, $4, now() + interval '10 minutes')
          `,
          [user.id, nonce, createWheelServerSeed(), commitment],
        ),
        duplicateCode,
        "Commitment nonces must be globally unique.",
      );

      await assert.rejects(
        pool.query(
          `
            INSERT INTO wheel_spin_commitments (
              user_id, nonce, server_seed, server_seed_hash, expires_at, status
            ) VALUES ($1, $2, $3, $4, now() + interval '10 minutes', 'BROKEN')
          `,
          [user.id, createWheelSpinNonce(), createWheelServerSeed(), commitment],
        ),
        checkCode,
        "Commitment statuses are constrained.",
      );

      await assert.rejects(
        pool.query(
          `
            INSERT INTO wheel_spin_commitments (
              user_id, nonce, server_seed, server_seed_hash, expires_at
            ) VALUES ($1, $2, $3, $4, now() + interval '10 minutes')
          `,
          [-1, createWheelSpinNonce(), createWheelServerSeed(), commitment],
        ),
        foreignKeyCode,
        "Commitments must reference a real user.",
      );

      await assert.rejects(
        pool.query(
          `
            INSERT INTO wheel_spin_commitments (
              user_id, nonce, server_seed, server_seed_hash, expires_at, used_spin_id
            ) VALUES ($1, $2, $3, $4, now() + interval '10 minutes', $5)
          `,
          [user.id, createWheelSpinNonce(), createWheelServerSeed(), commitment, spin.id],
        ),
        duplicateCode,
        "One spin cannot satisfy two commitments.",
      );

      const unlock = (
        await pool.query(
          `
            INSERT INTO ledger (user_id, username, type, amount, note, account, transaction_key)
            VALUES ($1, $2, 'referral', 0, 'wheel unlock', 'user', $3) RETURNING id
          `,
          [user.id, "wheel2-user", `referral-purchase:${randomUUID()}`],
        )
      ).rows[0];

      await pool.query(
        "INSERT INTO wheel_spins (user_id, prize, sector_index, spin_type, idempotency_key, spin_nonce, source_ledger_id) VALUES ($1, 0, 0, 'referral', $2, $3, $4)",
        [user.id, `wheel2:${randomUUID()}`, createWheelSpinNonce(), unlock.id],
      );
      await assert.rejects(
        pool.query(
          "INSERT INTO wheel_spins (user_id, prize, sector_index, spin_type, idempotency_key, spin_nonce, source_ledger_id) VALUES ($1, 0, 0, 'referral', $2, $3, $4)",
          [user.id, `wheel2:${randomUUID()}`, createWheelSpinNonce(), unlock.id],
        ),
        duplicateCode,
        "A referral purchase must unlock at most one spin.",
      );

      const validationSql = await readFile(new URL("../supabase/wheel1_validation.sql", import.meta.url), "utf8");
      const validationResult = await pool.query(validationSql);
      const results = Array.isArray(validationResult)
        ? validationResult.flatMap((result) => result.rows)
        : validationResult.rows;
      const checks = new Map(results.map((row) => [row.check_name, row]));
      for (const name of [
        "duplicate_idempotency_keys",
        "duplicate_welcome_spins",
        "duplicate_referral_events",
      ]) {
        assert.equal(checks.has(name), false, `${name} must be empty.`);
      }
      for (const name of [
        "legacy_untyped_spins",
        "legacy_missing_sector_index",
        "reward_without_deterministic_key",
        "vault_debit_without_deterministic_key",
      ]) {
        assert.equal(Number(checks.get(name)?.row_count ?? 0), 0, `${name} must be zero.`);
      }
      assert.equal(Number(checks.get("expected_financial_indexes")?.index_count ?? 0), 2);
      assert.equal(Number(checks.get("expected_indexes")?.index_count ?? 0), 3);
      assert.equal(Number(checks.get("expected_foreign_key")?.constraint_count ?? 0), 1);
      assert.equal(Number(checks.get("welcome_index_definition")?.index_count ?? 0), 1);
      assert.equal(Number(checks.get("referral_index_definition")?.index_count ?? 0), 1);

      const fairnessIndexes = (
        await pool.query(
          `
            SELECT indexname FROM pg_indexes
            WHERE schemaname = current_schema()
              AND indexname IN (
                'wheel_spins_spin_nonce_unique',
                'wheel_spin_commitments_used_spin_unique',
                'wheel_spin_commitments_user_status_idx'
              )
            ORDER BY indexname
          `,
        )
      ).rows.map((row) => row.indexname);
      assert.deepEqual(fairnessIndexes, [
        "wheel_spin_commitments_used_spin_unique",
        "wheel_spin_commitments_user_status_idx",
        "wheel_spins_spin_nonce_unique",
      ]);
    } finally {
      await pool?.end();
      await adminPool.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await adminPool.end();
    }
  },
);
