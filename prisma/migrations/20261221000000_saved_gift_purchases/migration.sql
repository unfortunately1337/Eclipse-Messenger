BEGIN;

ALTER TABLE "MoonGift" ADD COLUMN "selfPurchase" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MoonGift" DROP CONSTRAINT "MoonGift_check";
-- Existing gifts keep their old restriction. The explicit new scope identifies a self-purchase.
-- A NULL sender remains legal for the existing ON DELETE SET NULL referential action.
ALTER TABLE "MoonGift" ADD CONSTRAINT "MoonGift_purchase_scope_check"
  CHECK ("senderId" IS NULL OR (("senderId" = "recipientId") = "selfPurchase"));

COMMIT;
