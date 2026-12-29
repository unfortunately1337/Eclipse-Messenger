BEGIN;
ALTER TABLE "MoonGift" ADD COLUMN "upgradedVariant" TEXT;
ALTER TABLE "MoonGift" ADD COLUMN "upgradedAt" TIMESTAMPTZ(3);
ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_upgrade_check" CHECK (
  ("upgradedVariant" IS NULL AND "upgradedAt" IS NULL)
  OR (
    "upgradedVariant" IS NOT NULL
    AND "upgradedAt" IS NOT NULL
    AND "serialNumber" IS NOT NULL
    AND kind IN ('hockey-mask', 'cigar')
    AND "upgradedVariant" ~ '^[0-9]{2,3}$'
  )
);
COMMIT;
