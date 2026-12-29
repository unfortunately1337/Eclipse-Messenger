BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "MoonGift" DROP CONSTRAINT "MoonGift_upgrade_check";
ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_upgrade_check" CHECK (
  ("upgradedVariant" IS NULL AND "upgradedAt" IS NULL)
  OR (
    "upgradedVariant" IS NOT NULL
    AND "upgradedAt" IS NOT NULL
    AND "serialNumber" IS NOT NULL
    AND kind IN ('hockey-mask', 'cigar', 'ginger-cookie')
    AND "upgradedVariant" ~ '^[0-9]{2,3}$'
  )
);
COMMIT;
