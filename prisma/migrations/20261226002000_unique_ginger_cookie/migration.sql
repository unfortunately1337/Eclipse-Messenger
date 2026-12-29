BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "MoonGift" DROP CONSTRAINT "MoonGift_serial_check";

-- Preserve the price and the receipt of every previously purchased cookie.
WITH numbered AS (
  SELECT id, row_number() OVER (ORDER BY "createdAt", id) AS n
  FROM "MoonGift" WHERE kind = 'ginger-cookie'
)
UPDATE "MoonGift" g SET "serialNumber" = numbered.n
FROM numbered WHERE g.id = numbered.id;

INSERT INTO "MoonGiftIssue" (kind, issued)
SELECT kind, MAX("serialNumber") FROM "MoonGift"
WHERE kind = 'ginger-cookie' GROUP BY kind
ON CONFLICT (kind) DO UPDATE SET issued = GREATEST("MoonGiftIssue".issued, EXCLUDED.issued);

ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_serial_check" CHECK (
  ("serialNumber" IS NOT NULL) = (kind IN ('spark-midnight', 'spark-crimson', 'hockey-mask', 'cigar', 'ginger-cookie'))
  AND (
    "serialNumber" IS NULL
    OR (kind IN ('hockey-mask', 'cigar') AND "serialNumber" BETWEEN 1 AND 2500)
    OR (kind IN ('spark-midnight', 'spark-crimson', 'ginger-cookie') AND "serialNumber" BETWEEN 1 AND 5000)
  )
);
COMMIT;
