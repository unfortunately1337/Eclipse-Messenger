BEGIN;
ALTER TABLE "MoonGift" DROP CONSTRAINT "MoonGift_serial_check";
ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_serial_check" CHECK (
  ("serialNumber" IS NOT NULL) = (kind IN ('spark-midnight', 'spark-crimson', 'hockey-mask', 'cigar'))
  AND (
    "serialNumber" IS NULL
    OR (kind IN ('hockey-mask', 'cigar') AND "serialNumber" BETWEEN 1 AND 2500)
    OR (kind IN ('spark-midnight', 'spark-crimson') AND "serialNumber" BETWEEN 1 AND 5000)
  )
);
ALTER TABLE "MoonGiftIssue" DROP CONSTRAINT "MoonGiftIssue_issued_check";
ALTER TABLE "MoonGiftIssue" ADD CONSTRAINT "MoonGiftIssue_issued_check" CHECK (
  (kind IN ('hockey-mask', 'cigar') AND "issued" BETWEEN 1 AND 2500)
  OR (kind NOT IN ('hockey-mask', 'cigar') AND "issued" BETWEEN 1 AND 5000)
);
COMMIT;
