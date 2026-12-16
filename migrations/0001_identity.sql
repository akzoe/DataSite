CREATE TABLE user (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0, image TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
) STRICT;
CREATE TABLE session (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL, ip_address TEXT,
  user_agent TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
) STRICT;
CREATE INDEX session_user ON session(user_id);
CREATE INDEX session_expiry ON session(expires_at);
CREATE TABLE account (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL, provider_id TEXT NOT NULL, password TEXT,
  access_token TEXT, refresh_token TEXT, id_token TEXT, scope TEXT,
  access_token_expires_at INTEGER, refresh_token_expires_at INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  UNIQUE(provider_id,account_id)
) STRICT;
CREATE INDEX account_user ON account(user_id);
CREATE TABLE verification (
  id TEXT PRIMARY KEY, identifier TEXT NOT NULL, value TEXT NOT NULL,
  expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
) STRICT;
CREATE INDEX verification_identifier ON verification(identifier);
CREATE TABLE operators (
  user_id TEXT PRIMARY KEY REFERENCES user(id), added_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
