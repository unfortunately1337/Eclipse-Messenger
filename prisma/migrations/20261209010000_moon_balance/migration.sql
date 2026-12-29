ALTER TABLE "User"
  ADD COLUMN "moonBalance" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "User_moonBalance_nonnegative" CHECK ("moonBalance" >= 0);
