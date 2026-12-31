-- AlterTable: add preferred shopping websites array to user_preferences
ALTER TABLE "user_preferences"
  ADD COLUMN IF NOT EXISTS "preferred_shops" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
