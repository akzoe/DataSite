-- Published catalog membership is independent of operator pauses. Each scope must be resumed explicitly.
CREATE TABLE trial_pauses (
  scope TEXT NOT NULL CHECK (scope IN ('product','site','all')),
  target TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 160),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (scope,target),
  CHECK ((scope='all')=(target='*'))
) STRICT;

CREATE VIEW product_targets AS
  SELECT p.*,p.rowid AS placement,s.sponsored_id AS trial_id,
    CASE
      WHEN s.sponsored_id LIKE 'scrape:%' THEN json_extract('["'||replace(s.sponsored_id,':','","')||'"]','$[3]')
      WHEN s.sponsored_id IN ('google','images','shopping','news','videos','local','maps','reviews','trends','async') THEN 'google'
      WHEN s.sponsored_id IN ('company','people') THEN 'business'
      ELSE s.sponsored_id
    END AS target
  FROM products p JOIN sources s ON s.id=p.source_id;

CREATE VIEW market_products AS
  SELECT t.*,item.target IS NOT NULL AS item_paused,site.target IS NOT NULL AS site_paused,
    global.target IS NOT NULL AS all_paused,
    t.published=1 AND item.target IS NULL AND site.target IS NULL AND global.target IS NULL AS enabled
  FROM product_targets t
  LEFT JOIN trial_pauses item ON t.trial_id IS NOT NULL AND item.scope='product' AND item.target=t.slug
  LEFT JOIN trial_pauses site ON site.scope='site' AND site.target=t.target
  LEFT JOIN trial_pauses global ON t.trial_id IS NOT NULL AND global.scope='all' AND global.target='*';

CREATE VIEW available_products AS SELECT * FROM market_products WHERE enabled=1;

CREATE INDEX calls_history ON calls(user_id,created_at,id);
CREATE INDEX calls_recent ON calls(created_at,id);
CREATE INDEX calls_nonce ON calls(nonce);
CREATE INDEX calls_product ON calls(slug,created_at,id);
CREATE INDEX calls_key ON calls(key_id,created_at,id);
CREATE INDEX api_key_prefix ON api_keys(prefix);
CREATE INDEX payments_history ON payments(user_id,created_at,id);
CREATE INDEX payments_review ON payments((currency='TST'),created_at,id) WHERE state='pending' AND nonce<>'TRIAL';
CREATE INDEX payments_reviewed ON payments(reviewed_at,id) WHERE state<>'pending' AND nonce<>'TRIAL';
