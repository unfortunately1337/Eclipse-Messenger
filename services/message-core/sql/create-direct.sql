WITH input AS (SELECT $1::jsonb AS d), permitted AS MATERIALIZED (
  SELECT c."id" FROM "Conversation" c, input
  WHERE c."id" = d->>'scopeId'
    AND EXISTS (SELECT 1 FROM "ConversationParticipant" p WHERE p."conversationId" = c."id" AND p."userId" = d->>'senderId')
    AND ((d->>'kind' = 'saved' AND c."type" = 'saved' AND c."ownerUserId" = d->>'senderId')
      OR (d->>'kind' = 'direct' AND c."type" = 'direct'
        AND d->>'peerId' <> d->>'senderId'
        AND EXISTS (SELECT 1 FROM "ConversationParticipant" p WHERE p."conversationId" = c."id" AND p."userId" = d->>'peerId')
        AND (SELECT count(*) FROM "ConversationParticipant" p WHERE p."conversationId" = c."id") = 2))
), written AS (
  INSERT INTO "Message" ("id", "conversationId", "senderId", "senderKeyId", "senderKeyVersion", "recipientKeyId", "recipientKeyVersion", "encryptionScheme", "cipherText", "iv", "encryptedKeyForSender", "encryptedKeyForRecipient", "replyToMessageId", "createdAt")
  SELECT d->>'messageId', p."id", d->>'senderId', d->>'senderKeyId', (d->>'senderKeyVersion')::int,
    d->>'recipientKeyId', (d->>'recipientKeyVersion')::int, 'rsa-oaep-2048-sha256+a256gcm',
    d->>'cipherText', d->>'iv', d->>'encryptedKeyForSender', d->>'encryptedKeyForRecipient', d->>'replyToMessageId', NOW()
  FROM permitted p, input
  ON CONFLICT ("id") DO UPDATE SET "id" = EXCLUDED."id"
  WHERE "Message"."conversationId" = EXCLUDED."conversationId" AND "Message"."senderId" = EXCLUDED."senderId"
    AND "Message"."cipherText" IS NOT DISTINCT FROM EXCLUDED."cipherText"
    AND "Message"."iv" IS NOT DISTINCT FROM EXCLUDED."iv"
    AND "Message"."replyToMessageId" IS NOT DISTINCT FROM EXCLUDED."replyToMessageId"
    AND "Message"."encryptedKeyForSender" = EXCLUDED."encryptedKeyForSender"
    AND "Message"."encryptedKeyForRecipient" = EXCLUDED."encryptedKeyForRecipient"
  RETURNING "id", "conversationId", "senderId", "cipherText", "iv", "encryptedKeyForSender", "replyToMessageId", "createdAt"
), bumped AS (
  UPDATE "Conversation" SET "updatedAt" = NOW() WHERE "id" IN (SELECT "conversationId" FROM written)
)
SELECT EXISTS (SELECT 1 FROM permitted) AS authorized,
  (SELECT (to_jsonb(w) - 'conversationId') || jsonb_build_object('createdAt', to_char(w."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) FROM written w) AS message;
