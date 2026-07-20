-- Persisted display order. Default 0 means "unranked": such rows sort to the
-- top by date until a rearrange runs and assigns every row a positive rank.
ALTER TABLE achievements ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_achievements_sort ON achievements(user_id, sort_order);
