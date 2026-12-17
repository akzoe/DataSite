ALTER TABLE sources ADD COLUMN method TEXT NOT NULL DEFAULT 'GET' CHECK(method IN ('GET','POST'));
ALTER TABLE sources ADD COLUMN brightdata TEXT CHECK(brightdata IS NULL OR
  (method='POST' AND currency<>'TST' AND credential IS NULL AND header IS NULL));

CREATE TRIGGER trial_get_only BEFORE INSERT ON products
WHEN EXISTS(SELECT 1 FROM trial_feeds f JOIN sources s ON s.id=NEW.source_id
            WHERE f.slug=NEW.slug AND s.method<>'GET')
BEGIN SELECT RAISE(ABORT, 'trial_get_only'); END;
