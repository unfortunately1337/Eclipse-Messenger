BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE "WelcomeGiftClaim" (
  "userId" TEXT NOT NULL,
  "campaign" TEXT NOT NULL,
  "moonsCredited" INTEGER NOT NULL,
  "giftIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "claimedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "WelcomeGiftClaim_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "WelcomeGiftClaim_userId_campaign_key" UNIQUE ("userId", "campaign"),
  CONSTRAINT "WelcomeGiftClaim_moons_check" CHECK ("moonsCredited" > 0),
  CONSTRAINT "WelcomeGiftClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
