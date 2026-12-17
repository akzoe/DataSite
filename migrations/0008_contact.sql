CREATE TABLE contact_messages (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  handled_at INTEGER
) STRICT;

CREATE INDEX contact_age ON contact_messages(created_at);
CREATE INDEX contact_pending ON contact_messages(created_at) WHERE handled_at IS NULL;
