ALTER TABLE "User"
  ADD COLUMN "avatarDecoration" TEXT,
  ADD COLUMN "avatarDecorations" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "User_avatarDecoration_owned"
    CHECK ("avatarDecoration" IS NULL OR "avatarDecoration" = ANY("avatarDecorations"));
