-- Hosted sync is additive. Existing achievement/API/MCP callers keep their
-- existing columns and defaults while opt-in sync clients get a durable,
-- user-scoped change log and idempotency receipts.

ALTER TABLE users ADD COLUMN sync_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE achievements ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE achievements ADD COLUMN updated_at TEXT;
ALTER TABLE achievements ADD COLUMN deleted_at TEXT;

CREATE INDEX IF NOT EXISTS idx_achievements_sync_revision
  ON achievements(user_id, revision, id);
CREATE INDEX IF NOT EXISTS idx_achievements_sync_active
  ON achievements(user_id, deleted_at, revision);

CREATE TABLE IF NOT EXISTS sync_changes (
  user_id       INTEGER NOT NULL,
  revision      INTEGER NOT NULL,
  achievement_id INTEGER NOT NULL,
  operation     TEXT NOT NULL CHECK (operation IN ('upsert', 'delete')),
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT,
  record_json   TEXT,
  PRIMARY KEY (user_id, revision)
);

CREATE INDEX IF NOT EXISTS idx_sync_changes_pull
  ON sync_changes(user_id, revision);
CREATE INDEX IF NOT EXISTS idx_sync_changes_achievement
  ON sync_changes(user_id, achievement_id, revision DESC);

CREATE TABLE IF NOT EXISTS sync_mutation_receipts (
  user_id           INTEGER NOT NULL,
  client_mutation_id TEXT NOT NULL,
  request_hash      TEXT NOT NULL,
  result_json       TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, client_mutation_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_receipts_created
  ON sync_mutation_receipts(user_id, created_at);

-- Give records that predate sync a stable initial revision and make them
-- visible to the first pull. Newer writes receive revisions in sync.ts.
UPDATE achievements
SET updated_at = COALESCE(updated_at, created_at)
WHERE updated_at IS NULL;

WITH ranked AS (
  SELECT id, user_id,
         ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY id ASC) AS assigned_revision
  FROM achievements
  WHERE revision = 0
)
UPDATE achievements
SET revision = (
  SELECT assigned_revision FROM ranked WHERE ranked.id = achievements.id
)
WHERE id IN (SELECT id FROM ranked);

UPDATE users
SET sync_revision = COALESCE(
  (SELECT MAX(revision) FROM achievements WHERE achievements.user_id = users.id),
  0
);

INSERT INTO sync_changes(user_id, revision, achievement_id, operation, updated_at, deleted_at, record_json)
SELECT user_id,
       revision,
       id,
       'upsert',
       updated_at,
       NULL,
       json_object(
         'id', id,
         'title', title,
         'summary', summary,
         'what_i_did', what_i_did,
         'impact', impact,
         'skills', CASE WHEN json_valid(skills) THEN json(skills) ELSE json('[]') END,
         'complexity', complexity,
         'project', project,
         'links', CASE WHEN json_valid(links) THEN json(links) ELSE json('[]') END,
         'status', status,
         'occurred_on', occurred_on,
         'created_at', created_at,
         'kind', kind,
         'revision', revision,
         'updated_at', updated_at,
         'deleted_at', NULL
       )
FROM achievements
WHERE revision > 0;
