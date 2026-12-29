WITH input AS (SELECT $1::jsonb AS d), permitted AS MATERIALIZED (
  SELECT g."id" FROM "Group" g, input WHERE g."id" = d->>'scopeId'
    AND EXISTS (SELECT 1 FROM "GroupMember" m WHERE m."groupId" = g."id" AND m."userId" = d->>'senderId'
      AND (m."canPostMessages" OR g."ownerId" = m."userId"))
), written AS (
  INSERT INTO "GroupMessage" ("id", "groupId", "senderId", "text", "cipherText", "iv", "keyVersion", "replyToMessageId", "createdAt")
  SELECT d->>'messageId', p."id", d->>'senderId', NULL, d->>'cipherText', d->>'iv', (d->>'keyVersion')::int, d->>'replyToMessageId', NOW()
  FROM permitted p, input
  ON CONFLICT ("id") DO UPDATE SET "id" = EXCLUDED."id"
  WHERE "GroupMessage"."groupId" = EXCLUDED."groupId" AND "GroupMessage"."senderId" = EXCLUDED."senderId"
    AND "GroupMessage"."cipherText" IS NOT DISTINCT FROM EXCLUDED."cipherText"
    AND "GroupMessage"."iv" IS NOT DISTINCT FROM EXCLUDED."iv"
    AND "GroupMessage"."replyToMessageId" IS NOT DISTINCT FROM EXCLUDED."replyToMessageId"
    AND "GroupMessage"."keyVersion" IS NOT DISTINCT FROM EXCLUDED."keyVersion"
  RETURNING "id", "groupId", "senderId", "text", "cipherText", "iv", "keyVersion", "replyToMessageId", "createdAt"
), bumped AS (
  UPDATE "Group" SET "updatedAt" = NOW() WHERE "id" IN (SELECT "groupId" FROM written)
)
SELECT EXISTS (SELECT 1 FROM permitted) AS authorized,
  (SELECT (to_jsonb(w) - 'groupId') || jsonb_build_object('createdAt', to_char(w."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) FROM written w) AS message;
