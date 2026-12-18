CREATE TABLE site_legal (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  draft TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(draft)),
  published TEXT CHECK (published IS NULL OR json_valid(published)),
  published_at INTEGER,
  CHECK ((published IS NULL) = (published_at IS NULL))
) STRICT;
INSERT INTO site_legal(id) VALUES(1);
