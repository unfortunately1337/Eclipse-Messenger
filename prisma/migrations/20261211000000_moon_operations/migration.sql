BEGIN;

CREATE TABLE "MoonOperation" (
  "id" BIGSERIAL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "amount" INTEGER NOT NULL CHECK ("amount" <> 0),
  "reason" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "MoonOperation_userId_id_idx" ON "MoonOperation" ("userId", "id");

-- Include manual grants and adjustments made outside the shop.
CREATE FUNCTION record_moon_operation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  delta INTEGER := NEW."moonBalance";
BEGIN
  IF TG_OP = 'UPDATE' THEN
    delta := delta - OLD."moonBalance";
  END IF;
  IF delta <> 0 THEN
    INSERT INTO "MoonOperation" ("userId", "amount", "reason", "createdAt")
    VALUES (NEW."id", delta, NULLIF(current_setting('eclipse.moon_reason', true), ''), clock_timestamp());
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "User_record_moon_operation"
AFTER INSERT OR UPDATE OF "moonBalance" ON "User"
FOR EACH ROW EXECUTE FUNCTION record_moon_operation();

COMMIT;
