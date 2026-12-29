BEGIN;
CREATE TABLE "MoonGiftIssue" (
  "kind" TEXT PRIMARY KEY,
  "issued" INTEGER NOT NULL CHECK ("issued" BETWEEN 1 AND 5000)
);
ALTER TABLE "MoonGift" ADD COLUMN "serialNumber" INTEGER;
WITH numbered AS (
  SELECT id, row_number() OVER (PARTITION BY kind ORDER BY "createdAt", id) AS n
  FROM "MoonGift" WHERE kind IN ('spark-midnight', 'spark-crimson')
)
UPDATE "MoonGift" g SET "serialNumber" = numbered.n FROM numbered WHERE g.id = numbered.id;
INSERT INTO "MoonGiftIssue" ("kind", "issued")
  SELECT kind, MAX("serialNumber") FROM "MoonGift" WHERE "serialNumber" IS NOT NULL GROUP BY kind;
ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_serial_check" CHECK (
  ("serialNumber" IS NOT NULL) = (kind IN ('spark-midnight', 'spark-crimson'))
  AND ("serialNumber" IS NULL OR "serialNumber" BETWEEN 1 AND 5000)
);
CREATE UNIQUE INDEX "MoonGift_kind_serialNumber_key" ON "MoonGift" ("kind", "serialNumber");
COMMIT;
