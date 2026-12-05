BEGIN;

ALTER TABLE "wheel_spins"
  ADD COLUMN IF NOT EXISTS "sector_index" integer,
  ADD COLUMN IF NOT EXISTS "spin_type" text,
  ADD COLUMN IF NOT EXISTS "idempotency_key" text,
  ADD COLUMN IF NOT EXISTS "source_ledger_id" integer;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "wheel_spins"
    WHERE "idempotency_key" IS NOT NULL
    GROUP BY "idempotency_key"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'duplicate wheel idempotency keys detected';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "wheel_spins"
    WHERE "spin_type" = 'welcome'
    GROUP BY "user_id"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'duplicate welcome wheel spins detected';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "wheel_spins"
    WHERE "spin_type" = 'referral' AND "source_ledger_id" IS NOT NULL
    GROUP BY "source_ledger_id"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'duplicate referral wheel rewards detected';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'wheel_spins_source_ledger_id_ledger_id_fk'
  ) THEN
    ALTER TABLE "wheel_spins"
      ADD CONSTRAINT "wheel_spins_source_ledger_id_ledger_id_fk"
      FOREIGN KEY ("source_ledger_id") REFERENCES "ledger"("id") ON DELETE RESTRICT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "wheel_spins_idempotency_key_unique"
  ON "wheel_spins" ("idempotency_key");
CREATE UNIQUE INDEX IF NOT EXISTS "wheel_spins_welcome_user_unique"
  ON "wheel_spins" ("user_id") WHERE "spin_type" = 'welcome';
CREATE UNIQUE INDEX IF NOT EXISTS "wheel_spins_referral_event_unique"
  ON "wheel_spins" ("source_ledger_id") WHERE "spin_type" = 'referral';

COMMIT;
