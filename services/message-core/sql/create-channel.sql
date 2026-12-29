WITH input AS (SELECT $1::jsonb AS d), permitted AS MATERIALIZED (
  SELECT c."id" FROM "Channel" c, input WHERE c."id" = d->>'scopeId'
    AND (c."ownerId" = d->>'senderId' OR EXISTS (
      SELECT 1 FROM "ChannelSubscriber" s WHERE s."channelId" = c."id" AND s."userId" = d->>'senderId'
        AND s."role" = 'admin' AND s."canPostMessages"))
), written AS (
  INSERT INTO "ChannelPost" ("id", "channelId", "authorId", "text", "cipherText", "iv", "keyVersion", "replyToMessageId", "viewsCount", "createdAt")
  SELECT d->>'messageId', p."id", d->>'senderId', NULL, d->>'cipherText', d->>'iv', (d->>'keyVersion')::int, d->>'replyToMessageId', 0, NOW()
  FROM permitted p, input
  ON CONFLICT ("id") DO UPDATE SET "id" = EXCLUDED."id"
  WHERE "ChannelPost"."channelId" = EXCLUDED."channelId" AND "ChannelPost"."authorId" = EXCLUDED."authorId"
    AND "ChannelPost"."cipherText" IS NOT DISTINCT FROM EXCLUDED."cipherText"
    AND "ChannelPost"."iv" IS NOT DISTINCT FROM EXCLUDED."iv"
    AND "ChannelPost"."replyToMessageId" IS NOT DISTINCT FROM EXCLUDED."replyToMessageId"
    AND "ChannelPost"."keyVersion" IS NOT DISTINCT FROM EXCLUDED."keyVersion"
  RETURNING "id", "channelId", "authorId", "text", "cipherText", "iv", "keyVersion", "replyToMessageId", "viewsCount", "createdAt"
), bumped AS (
  UPDATE "Channel" SET "updatedAt" = NOW() WHERE "id" IN (SELECT "channelId" FROM written)
)
SELECT EXISTS (SELECT 1 FROM permitted) AS authorized,
  (SELECT (to_jsonb(w) - 'channelId') || jsonb_build_object('createdAt', to_char(w."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) FROM written w) AS message;
