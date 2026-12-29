ALTER TABLE "MoonGift" ADD COLUMN "exchangedMoons" INTEGER,
  ADD CONSTRAINT "MoonGift_exchange_check" CHECK ("exchangedMoons" IS NULL OR
    ("exchangedMoons" > 0 AND "exchangedMoons" < "price" AND NOT "displayed"));
