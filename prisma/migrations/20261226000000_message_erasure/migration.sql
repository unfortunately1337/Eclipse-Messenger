BEGIN;

-- A hidden row is only useful while somebody else can still see the message.
-- A statement trigger also covers read-and-delete, bulk deletion and cascades.
CREATE FUNCTION eclipse_cleanup_deleted_messages() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM removed) THEN RETURN NULL; END IF;
  DELETE FROM "HiddenChatMessage" h USING removed r
  WHERE h."messageId" = r.id AND CASE TG_TABLE_NAME
    WHEN 'Message' THEN h."chatType" IN ('direct', 'saved', 'eclipse')
    WHEN 'GroupMessage' THEN h."chatType" = 'group'
    WHEN 'ChannelPost' THEN h."chatType" = 'channel'
  END;
  DELETE FROM "MediaPlayback" p USING removed r WHERE p."messageId" = r.id;
  DELETE FROM "PollVote" v USING removed r WHERE v."messageId" = r.id;
  IF TG_TABLE_NAME = 'Message' THEN
    DELETE FROM "BotUpdate" b USING removed r WHERE b."dedupKey" = 'message:' || r.id;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER eclipse_delete_message AFTER DELETE ON "Message"
  REFERENCING OLD TABLE AS removed FOR EACH STATEMENT EXECUTE FUNCTION eclipse_cleanup_deleted_messages();
CREATE TRIGGER eclipse_delete_group_message AFTER DELETE ON "GroupMessage"
  REFERENCING OLD TABLE AS removed FOR EACH STATEMENT EXECUTE FUNCTION eclipse_cleanup_deleted_messages();
CREATE TRIGGER eclipse_delete_channel_post AFTER DELETE ON "ChannelPost"
  REFERENCING OLD TABLE AS removed FOR EACH STATEMENT EXECUTE FUNCTION eclipse_cleanup_deleted_messages();

-- Restrict the last-reader rule to private dialogs. Group and channel readers
-- may join later and only an authorized deletion should remove shared posts.
CREATE FUNCTION eclipse_remove_hidden_messages() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM added WHERE "chatType" IN ('direct', 'saved', 'eclipse')) THEN RETURN NULL; END IF;

  -- Two participants can hide the same message concurrently. Lock in a stable
  -- order before taking the next READ COMMITTED snapshot to see both changes.
  PERFORM m.id FROM "Message" m
    JOIN added h ON h."messageId" = m.id
    WHERE h."chatType" IN ('direct', 'saved', 'eclipse')
    ORDER BY m.id FOR UPDATE OF m;

  DELETE FROM "Message" m USING added h, "Conversation" c
  WHERE m.id = h."messageId" AND c.id = m."conversationId" AND c.type = h."chatType"
    AND ((c.type IN ('saved', 'eclipse') AND c."ownerUserId" = h."userId")
      OR (c.type = 'direct'
          AND EXISTS (SELECT 1 FROM "ConversationParticipant" p
            WHERE p."conversationId" = c.id AND p."userId" = h."userId")
          AND NOT EXISTS (
            SELECT 1 FROM "ConversationParticipant" p
            WHERE p."conversationId" = c.id AND NOT EXISTS (
              SELECT 1 FROM "HiddenChatMessage" other
              WHERE other."messageId" = m.id AND other."userId" = p."userId"
                AND other."chatType" = 'direct'
            )
          )));

  -- Handle a concurrent delete-for-everyone that beat the insert to the lock.
  DELETE FROM "HiddenChatMessage" h USING added a
    WHERE h.id = a.id AND h."chatType" IN ('direct', 'saved', 'eclipse')
      AND NOT EXISTS (SELECT 1 FROM "Message" m WHERE m.id = h."messageId");
  RETURN NULL;
END $$;

CREATE TRIGGER eclipse_private_message_visibility AFTER INSERT ON "HiddenChatMessage"
  REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION eclipse_remove_hidden_messages();

-- Reconcile only confirmed deletions from older clients. Never infer a
-- two-sided deletion from a lone marker in an incomplete direct conversation.
DELETE FROM "Message" m USING "Conversation" c
WHERE c.id = m."conversationId" AND (
  (c.type IN ('saved', 'eclipse') AND EXISTS (
    SELECT 1 FROM "HiddenChatMessage" h WHERE h."userId" = c."ownerUserId"
      AND h."chatType" = c.type AND h."messageId" = m.id
  )) OR (c.type = 'direct' AND m.id IN (
    SELECT h."messageId" FROM "HiddenChatMessage" h
    JOIN "Message" dm ON dm.id = h."messageId"
    JOIN "ConversationParticipant" p ON p."conversationId" = dm."conversationId" AND p."userId" = h."userId"
    WHERE h."chatType" = 'direct' GROUP BY h."messageId", dm."conversationId"
    HAVING count(*) >= 2 AND count(*) = (SELECT count(*) FROM "ConversationParticipant" cp
      WHERE cp."conversationId" = dm."conversationId")
  ))
);
DELETE FROM "HiddenChatMessage" h WHERE
  (h."chatType" IN ('direct', 'saved', 'eclipse') AND NOT EXISTS (SELECT 1 FROM "Message" m WHERE m.id = h."messageId"))
  OR (h."chatType" = 'group' AND NOT EXISTS (SELECT 1 FROM "GroupMessage" m WHERE m.id = h."messageId"))
  OR (h."chatType" = 'channel' AND NOT EXISTS (SELECT 1 FROM "ChannelPost" m WHERE m.id = h."messageId"));

COMMIT;
