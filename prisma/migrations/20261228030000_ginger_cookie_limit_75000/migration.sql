BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "MoonGift" DROP CONSTRAINT "MoonGift_serial_check";
ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_serial_check" CHECK (
  (("serialNumber" IS NOT NULL) = (kind IN ('spark-midnight', 'spark-crimson', 'hockey-mask', 'cigar', 'ginger-cookie', 'kitten')))
  AND (
    "serialNumber" IS NULL
    OR (kind = 'kitten' AND "serialNumber" >= 1 AND "serialNumber" <= 1250)
    OR (kind IN ('hockey-mask', 'cigar') AND "serialNumber" >= 1 AND "serialNumber" <= 2500)
    OR (kind IN ('spark-midnight', 'spark-crimson') AND "serialNumber" >= 1 AND "serialNumber" <= 5000)
    OR (kind = 'ginger-cookie' AND "serialNumber" >= 1 AND "serialNumber" <= 75000)
  )
);

ALTER TABLE "MoonGiftIssue" DROP CONSTRAINT "MoonGiftIssue_issued_check";
ALTER TABLE "MoonGiftIssue" ADD CONSTRAINT "MoonGiftIssue_issued_check" CHECK (
  (kind = 'kitten' AND issued >= 1 AND issued <= 1250)
  OR (kind IN ('hockey-mask', 'cigar') AND issued >= 1 AND issued <= 2500)
  OR (kind = 'ginger-cookie' AND issued >= 1 AND issued <= 75000)
  OR (kind NOT IN ('kitten', 'hockey-mask', 'cigar', 'ginger-cookie') AND issued >= 1 AND issued <= 5000)
);

COMMIT;
