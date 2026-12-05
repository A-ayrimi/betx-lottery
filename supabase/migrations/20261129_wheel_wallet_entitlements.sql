BEGIN;

ALTER TABLE "wheel_spins"
  ADD COLUMN IF NOT EXISTS "wallet_address" text;

UPDATE "wheel_spins" s
SET "wallet_address" = u."wallet_address"
FROM "users" u
WHERE s."user_id" = u."id"
  AND s."wallet_address" IS NULL;

UPDATE "users" i
SET "referrer_user_id" = r."id"
FROM "users" r
WHERE i."referred_by" = r."referral_code"
  AND i."referrer_user_id" IS NULL
  AND r."id" <> i."id"
  AND (r."wallet_address" IS NULL OR i."wallet_address" IS NULL OR r."wallet_address" <> i."wallet_address");

COMMIT;
