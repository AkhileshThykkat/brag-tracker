-- Achievements: one row per thing worth putting on a resume / LinkedIn.
-- JSON-array fields (skills, links) are stored as TEXT and parsed in the Worker.
CREATE TABLE IF NOT EXISTS achievements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT    NOT NULL,
  summary      TEXT    NOT NULL,            -- one-line, resume-bullet-ready
  what_i_did   TEXT    NOT NULL DEFAULT '', -- generalized technical detail (no proprietary architecture)
  impact       TEXT    NOT NULL DEFAULT '', -- metrics / outcome
  skills       TEXT    NOT NULL DEFAULT '[]', -- JSON array of strings
  complexity   TEXT    NOT NULL DEFAULT '', -- why it was non-trivial
  project      TEXT    NOT NULL DEFAULT '', -- generic project label
  links        TEXT    NOT NULL DEFAULT '[]', -- JSON array of {label,url}
  status       TEXT    NOT NULL DEFAULT 'shipped', -- shipped | in-progress | prototype
  occurred_on  TEXT    NOT NULL,            -- ISO date (YYYY-MM-DD)
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_achievements_occurred_on ON achievements(occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_achievements_project     ON achievements(project);
