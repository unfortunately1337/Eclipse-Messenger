-- Previously all profile gifts kept the sender and greeting private.
ALTER TABLE "MoonGift" ADD COLUMN "hideSender" BOOLEAN NOT NULL DEFAULT true;
