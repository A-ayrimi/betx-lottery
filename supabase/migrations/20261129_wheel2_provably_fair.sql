ALTER TABLE "wheel_spins"
  ADD COLUMN IF NOT EXISTS "server_seed" text,
  ADD COLUMN IF NOT EXISTS "server_seed_hash" text,
  ADD COLUMN IF NOT EXISTS "client_seed" text,
  ADD COLUMN IF NOT EXISTS "spin_nonce" text,
  ADD COLUMN IF NOT EXISTS "profit_cents_at_spin" integer;

CREATE UNIQUE INDEX IF NOT EXISTS "wheel_spins_spin_nonce_unique" ON "wheel_spins" ("spin_nonce");

CREATE TABLE IF NOT EXISTS "wheel_spin_commitments" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" integer NOT NULL,
  "nonce" text NOT NULL,
  "server_seed" text NOT NULL,
  "server_seed_hash" text NOT NULL,
  "client_seed" text,
  "status" text DEFAULT 'COMMITTED' NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_spin_id" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "wheel_spin_commitments_nonce_unique" UNIQUE("nonce"),
  CONSTRAINT "wheel_spin_commitments_status_valid" CHECK ("status" IN ('COMMITTED', 'USED', 'EXPIRED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "wheel_spin_commitments_used_spin_unique" ON "wheel_spin_commitments" ("used_spin_id") WHERE "used_spin_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "wheel_spin_commitments_user_status_idx" ON "wheel_spin_commitments" ("user_id", "status");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'wheel_spin_commitments_user_id_users_id_fk'
  ) THEN
    ALTER TABLE "wheel_spin_commitments"
      ADD CONSTRAINT "wheel_spin_commitments_user_id_users_id_fk"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'wheel_spin_commitments_used_spin_id_wheel_spins_id_fk'
  ) THEN
    ALTER TABLE "wheel_spin_commitments"
      ADD CONSTRAINT "wheel_spin_commitments_used_spin_id_wheel_spins_id_fk"
      FOREIGN KEY ("used_spin_id") REFERENCES "wheel_spins"("id") ON DELETE RESTRICT;
  END IF;
END $$;
