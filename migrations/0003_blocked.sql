-- Admin can block a user so removal survives open signup: a blocked email that signs
-- in again is refused instead of getting a fresh tenant. Delete = purge; block = ban.
ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;
