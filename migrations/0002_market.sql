CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK(id=1), currency TEXT CHECK(currency IN ('HKD','USD','CNY','EUR','GBP','SGD')),
  instructions TEXT, active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1)),
  CHECK(active=0 OR (currency IS NOT NULL AND instructions IS NOT NULL AND length(trim(instructions))>0))
) STRICT;
INSERT INTO settings(id) VALUES (1);
CREATE TRIGGER fixed_currency BEFORE UPDATE OF currency ON settings
WHEN OLD.currency IS NOT NULL AND NEW.currency IS NOT OLD.currency
BEGIN SELECT RAISE(ABORT, 'fixed_currency'); END;

CREATE TABLE sources (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL,
  hostname TEXT NOT NULL, parameter TEXT, field TEXT NOT NULL,
  credential TEXT, header TEXT CHECK(header IN ('Bearer','X-API-Key')),
  attribution TEXT NOT NULL, currency TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK((credential IS NULL) = (header IS NULL)),
  CHECK(currency<>'TST' OR credential IS NULL)
) STRICT;
CREATE TABLE products (
  slug TEXT PRIMARY KEY, source_id TEXT NOT NULL REFERENCES sources(id), title TEXT NOT NULL,
  description TEXT NOT NULL, price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 10000000),
  currency TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(slug,currency,price)
) STRICT;
CREATE TRIGGER source_terms BEFORE INSERT ON products
WHEN NOT EXISTS(SELECT 1 FROM sources WHERE id=NEW.source_id AND currency=NEW.currency)
BEGIN SELECT RAISE(ABORT, 'source_terms'); END;
CREATE TRIGGER fixed_product BEFORE UPDATE OF slug,source_id,price,currency ON products
BEGIN SELECT RAISE(ABORT, 'fixed_product'); END;
CREATE TABLE api_keys (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user(id),
  label TEXT NOT NULL, prefix TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, currency TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()), revoked_at INTEGER,
  UNIQUE(id,user_id,currency)
) STRICT;
CREATE INDEX keys_user ON api_keys(user_id,created_at);
CREATE TABLE audit (
  seq INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL, subject TEXT NOT NULL, details TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit
BEGIN SELECT RAISE(ABORT, 'immutable_audit'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit
BEGIN SELECT RAISE(ABORT, 'immutable_audit'); END;
