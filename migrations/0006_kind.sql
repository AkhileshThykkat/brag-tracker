-- Work-vs-not classification. Every achievement gets a `kind`; only 'work' entries ever
-- reach the résumé/LinkedIn exports and the main dashboard. 'personal' (a life win) and
-- 'diary' (sentimental note) are quarantined onto a separate page — so even a client that
-- bypasses the MCP tool and writes straight to the API can't pollute the professional log.
-- Additive: existing rows default to 'work' (they were all work before this existed).
ALTER TABLE achievements ADD COLUMN kind TEXT NOT NULL DEFAULT 'work'; -- work | personal | diary

CREATE INDEX IF NOT EXISTS idx_achievements_kind ON achievements(user_id, kind);
