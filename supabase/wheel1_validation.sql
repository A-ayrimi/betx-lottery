SELECT 'duplicate_idempotency_keys' AS check_name, "idempotency_key", count(*) AS duplicate_count
FROM "wheel_spins"
WHERE "idempotency_key" IS NOT NULL
GROUP BY "idempotency_key"
HAVING count(*) > 1;

SELECT 'duplicate_welcome_spins' AS check_name, "user_id", count(*) AS duplicate_count
FROM "wheel_spins"
WHERE "spin_type" = 'welcome'
GROUP BY "user_id"
HAVING count(*) > 1;

SELECT 'duplicate_referral_events' AS check_name, "source_ledger_id", count(*) AS duplicate_count
FROM "wheel_spins"
WHERE "spin_type" = 'referral' AND "source_ledger_id" IS NOT NULL
GROUP BY "source_ledger_id"
HAVING count(*) > 1;

SELECT 'legacy_untyped_spins' AS check_name, count(*) AS row_count
FROM "wheel_spins"
WHERE "spin_type" IS NULL;

SELECT 'legacy_missing_sector_index' AS check_name, count(*) AS row_count
FROM "wheel_spins"
WHERE "sector_index" IS NULL;

SELECT 'reward_without_deterministic_key' AS check_name, count(*) AS row_count
FROM "ledger"
WHERE "type" = 'spin'
  AND ("transaction_key" IS NULL OR "transaction_key" NOT LIKE 'wheel-spin:%:reward-credit');

SELECT 'vault_debit_without_deterministic_key' AS check_name, count(*) AS row_count
FROM "ledger"
WHERE "type" = 'vault_spin_debit'
  AND ("transaction_key" IS NULL OR "transaction_key" NOT LIKE 'wheel-spin:%:vault-debit');

SELECT 'expected_financial_indexes' AS check_name, count(*) AS index_count
FROM pg_indexes
WHERE schemaname = current_schema()
  AND indexname IN ('ledger_reference_unique', 'ledger_transaction_key_unique');

SELECT 'expected_indexes' AS check_name, count(*) AS index_count
FROM pg_indexes
WHERE schemaname = current_schema()
  AND indexname IN (
    'wheel_spins_idempotency_key_unique',
    'wheel_spins_welcome_user_unique',
    'wheel_spins_referral_event_unique'
  );

SELECT 'expected_foreign_key' AS check_name, count(*) AS constraint_count
FROM pg_constraint
WHERE connamespace = current_schema()::regnamespace
  AND conname = 'wheel_spins_source_ledger_id_ledger_id_fk';

SELECT 'welcome_index_definition' AS check_name, count(*) AS index_count
FROM pg_indexes
WHERE schemaname = current_schema()
  AND indexname = 'wheel_spins_welcome_user_unique'
  AND indexdef LIKE '%wheel_spins USING btree (user_id)%'
  AND indexdef LIKE '%WHERE (spin_type = ''welcome''::text)%';

SELECT 'referral_index_definition' AS check_name, count(*) AS index_count
FROM pg_indexes
WHERE schemaname = current_schema()
  AND indexname = 'wheel_spins_referral_event_unique'
  AND indexdef LIKE '%wheel_spins USING btree (source_ledger_id)%'
  AND indexdef LIKE '%WHERE (spin_type = ''referral''::text)%';
