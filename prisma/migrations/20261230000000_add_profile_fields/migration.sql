-- AlterTable: add gender, age group, sizing, budget, and appearance fields to user_preferences
ALTER TABLE "user_preferences"
  ADD COLUMN IF NOT EXISTS "gender" TEXT DEFAULT 'women',
  ADD COLUMN IF NOT EXISTS "age_group" TEXT,
  ADD COLUMN IF NOT EXISTS "dress_size" TEXT,
  ADD COLUMN IF NOT EXISTS "shoe_size" TEXT,
  ADD COLUMN IF NOT EXISTS "budget_per_item" TEXT DEFAULT '60_to_120',
  ADD COLUMN IF NOT EXISTS "skin_tone" TEXT,
  ADD COLUMN IF NOT EXISTS "hair_color" TEXT;
