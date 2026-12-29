BEGIN;

CREATE TABLE "MoonGift" (
  "id" UUID PRIMARY KEY,
  "senderId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "recipientId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "requestId" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "price" INTEGER NOT NULL CHECK ("price" > 0),
  "greeting" TEXT,
  "displayed" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("senderId" IS DISTINCT FROM "recipientId")
);

CREATE UNIQUE INDEX "MoonGift_senderId_requestId_key" ON "MoonGift" ("senderId", "requestId");
CREATE INDEX "MoonGift_recipientId_createdAt_id_idx" ON "MoonGift" ("recipientId", "createdAt", "id");
CREATE INDEX "MoonGift_recipientId_displayed_createdAt_id_idx" ON "MoonGift" ("recipientId", "displayed", "createdAt", "id");

COMMIT;
