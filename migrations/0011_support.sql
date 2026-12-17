-- Keep existing operators as administrators. Limited roles are granted explicitly.
ALTER TABLE operators ADD COLUMN role TEXT NOT NULL DEFAULT 'admin'
  CHECK (role IN ('admin','finance','catalog','support'));
ALTER TABLE contact_messages ADD COLUMN owner TEXT REFERENCES user(id);
ALTER TABLE contact_messages ADD COLUMN order_id TEXT REFERENCES calls(id);
ALTER TABLE contact_messages ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
CREATE INDEX contact_order ON contact_messages(order_id);
CREATE INDEX contact_queue ON contact_messages((handled_at IS NULL),created_at,id);
CREATE TABLE recovery_keys (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  digest TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE TABLE email_requests (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  requested_at INTEGER NOT NULL DEFAULT (unixepoch()),
  issued_at INTEGER,
  digest TEXT
) STRICT;
CREATE TABLE input_rejections (
  day INTEGER NOT NULL, slug TEXT NOT NULL REFERENCES products(slug),
  rejected INTEGER NOT NULL CHECK (rejected>0),
  PRIMARY KEY (day,slug)
) STRICT;
