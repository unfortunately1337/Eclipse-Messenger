BEGIN;
CREATE TABLE "MediaPlayback" (
  "messageId" TEXT NOT NULL,
  "viewerId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "senderId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "playedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("messageId", "viewerId")
);
CREATE INDEX "MediaPlayback_senderId_messageId_idx" ON "MediaPlayback" ("senderId","messageId");
COMMIT;
