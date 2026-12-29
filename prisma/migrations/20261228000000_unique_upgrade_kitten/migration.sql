BEGIN;
SET LOCAL lock_timeout = '5s';

-- Drop old check before backfilling serial numbers for existing kitten rows.
ALTER TABLE "MoonGift" DROP CONSTRAINT "MoonGift_serial_check";

-- Backfill sequential serial numbers for existing kitten gifts in chronological order.
WITH numbered AS (
  SELECT id, row_number() OVER (ORDER BY "createdAt", id) AS n
  FROM "MoonGift"
  WHERE kind = 'kitten'
    AND "serialNumber" IS NULL
)
UPDATE "MoonGift" g
SET "serialNumber" = numbered.n
FROM numbered
WHERE g.id = numbered.id;

INSERT INTO "MoonGiftIssue" (kind, issued, upgraded)
SELECT 'kitten', MAX("serialNumber"), 0
FROM "MoonGift"
WHERE kind = 'kitten'
HAVING MAX("serialNumber") IS NOT NULL
ON CONFLICT (kind) DO UPDATE SET issued = GREATEST("MoonGiftIssue".issued, EXCLUDED.issued);

ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_serial_check" CHECK (
  (("serialNumber" IS NOT NULL) = (kind IN ('spark-midnight', 'spark-crimson', 'hockey-mask', 'cigar', 'ginger-cookie', 'kitten')))
  AND (
    "serialNumber" IS NULL
    OR (kind IN ('hockey-mask', 'cigar', 'kitten') AND "serialNumber" >= 1 AND "serialNumber" <= 2500)
    OR (kind IN ('spark-midnight', 'spark-crimson', 'ginger-cookie') AND "serialNumber" >= 1 AND "serialNumber" <= 5000)
  )
);

ALTER TABLE "MoonGift" DROP CONSTRAINT "MoonGift_upgrade_check";
ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_upgrade_check" CHECK (
  ("upgradedVariant" IS NULL AND "upgradedAt" IS NULL AND "upgradedNumber" IS NULL)
  OR (
    "upgradedVariant" IS NOT NULL
    AND "upgradedAt" IS NOT NULL
    AND "upgradedNumber" IS NOT NULL
    AND "upgradedNumber" >= 1
    AND "serialNumber" IS NOT NULL
    AND kind IN ('hockey-mask', 'cigar', 'ginger-cookie', 'kitten')
    AND "upgradedVariant" ~ '^[0-9]{2,3}$'
  )
);

COMMIT;
