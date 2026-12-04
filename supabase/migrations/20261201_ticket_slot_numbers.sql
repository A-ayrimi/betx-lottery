BEGIN;

ALTER TABLE "tickets"
  ADD COLUMN IF NOT EXISTS "slot_number" integer;

WITH ranked AS (
  SELECT
    id,
    row_number() OVER (PARTITION BY round_id ORDER BY id)::integer AS slot_number
  FROM "tickets"
)
UPDATE "tickets" AS ticket
SET "slot_number" = ranked.slot_number
FROM ranked
WHERE ticket.id = ranked.id
  AND ticket.slot_number IS NULL;

ALTER TABLE "tickets"
  ALTER COLUMN "slot_number" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "tickets_round_slot_unique"
  ON "tickets" ("round_id", "slot_number");

COMMIT;
