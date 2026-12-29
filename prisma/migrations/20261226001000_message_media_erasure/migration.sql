BEGIN;

-- Message-specific grants only reference encrypted uploads already scoped to a
-- chat. They are never public URL grants or profile artwork.
CREATE FUNCTION eclipse_retire_message_media() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  scope_name text := CASE TG_TABLE_NAME
    WHEN 'Message' THEN 'message:private'
    WHEN 'GroupMessage' THEN 'message:group'
    WHEN 'ChannelPost' THEN 'message:channel'
  END;
  affected text[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM removed) THEN RETURN NULL; END IF;
  SELECT array_agg(DISTINCT g."mediaAssetId") INTO affected
  FROM "MediaAssetAccess" g JOIN removed r ON r.id = g."scopeId"
  WHERE g."scopeType" = scope_name;
  IF affected IS NULL THEN RETURN NULL; END IF;

  -- Serialize against new links and concurrent removals of a shared upload.
  PERFORM id FROM "MediaAsset" WHERE id = ANY(affected) ORDER BY id FOR UPDATE;
  DELETE FROM "MediaAssetAccess" g USING removed r
    WHERE g."scopeType" = scope_name AND g."scopeId" = r.id;
  UPDATE "MediaAsset" a SET status = 'deleting', "expiresAt" = NOW()
    WHERE a.id = ANY(affected) AND a.status = 'ready' AND a."clientEncrypted"
      AND a."scopeType" IN ('conversation','saved','group','channel')
      AND NOT EXISTS (SELECT 1 FROM "MediaAssetAccess" keep WHERE keep."mediaAssetId" = a.id);
  RETURN NULL;
END $$;

CREATE TRIGGER eclipse_delete_private_attachments AFTER DELETE ON "Message"
  REFERENCING OLD TABLE AS removed FOR EACH STATEMENT EXECUTE FUNCTION eclipse_retire_message_media();
CREATE TRIGGER eclipse_delete_group_attachments AFTER DELETE ON "GroupMessage"
  REFERENCING OLD TABLE AS removed FOR EACH STATEMENT EXECUTE FUNCTION eclipse_retire_message_media();
CREATE TRIGGER eclipse_delete_channel_attachments AFTER DELETE ON "ChannelPost"
  REFERENCING OLD TABLE AS removed FOR EACH STATEMENT EXECUTE FUNCTION eclipse_retire_message_media();

-- Removing a whole dialog also retires encrypted files uploaded by older
-- clients which could only be attributed to the dialog, not a single message.
CREATE FUNCTION eclipse_retire_conversation_media() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "MediaAsset" a SET status = 'deleting', "expiresAt" = NOW()
    FROM removed c WHERE c.type = 'direct' AND a."scopeType" = 'conversation'
      AND a."scopeId" = c.id AND a.status = 'ready' AND a."clientEncrypted"
      AND NOT EXISTS (SELECT 1 FROM "MediaAssetAccess" keep WHERE keep."mediaAssetId" = a.id);
  DELETE FROM "MediaAssetAccess" g USING removed c
    WHERE g."scopeType" = 'conversation' AND g."scopeId" = c.id AND c.type = 'direct';
  RETURN NULL;
END $$;
CREATE TRIGGER eclipse_delete_conversation_attachments AFTER DELETE ON "Conversation"
  REFERENCING OLD TABLE AS removed FOR EACH STATEMENT EXECUTE FUNCTION eclipse_retire_conversation_media();

CREATE INDEX "MediaAsset_deleting_idx" ON "MediaAsset" ("expiresAt", id) WHERE status = 'deleting';
COMMIT;
