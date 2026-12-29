BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "MoonGiftIssue" ADD COLUMN "upgraded" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "MoonGift" ADD COLUMN "upgradedNumber" INTEGER;

-- Assign sequential upgrade numbers to existing upgraded gifts per kind in chronological order.
WITH numbered AS (
  SELECT id, row_number() OVER (PARTITION BY kind ORDER BY "upgradedAt", id) AS n
  FROM "MoonGift"
  WHERE "upgradedVariant" IS NOT NULL
)
UPDATE "MoonGift" g SET "upgradedNumber" = numbered.n
FROM numbered
WHERE g.id = numbered.id;

INSERT INTO "MoonGiftIssue" (kind, issued, upgraded)
SELECT kind, COALESCE(MAX("serialNumber"), 0), MAX("upgradedNumber")
FROM "MoonGift"
WHERE "upgradedNumber" IS NOT NULL
GROUP BY kind
ON CONFLICT (kind) DO UPDATE SET upgraded = GREATEST("MoonGiftIssue".upgraded, EXCLUDED.upgraded);

ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_kind_upgradedNumber_key" UNIQUE (kind, "upgradedNumber");

ALTER TABLE "MoonGift" DROP CONSTRAINT "MoonGift_upgrade_check";
ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_upgrade_check" CHECK (
  ("upgradedVariant" IS NULL AND "upgradedAt" IS NULL AND "upgradedNumber" IS NULL)
  OR (
    "upgradedVariant" IS NOT NULL
    AND "upgradedAt" IS NOT NULL
    AND "upgradedNumber" IS NOT NULL
    AND "upgradedNumber" >= 1
    AND "serialNumber" IS NOT NULL
    AND kind IN ('hockey-mask', 'cigar', 'ginger-cookie')
    AND "upgradedVariant" ~ '^[0-9]{2,3}$'
  )
);

COMMIT;
