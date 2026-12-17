-- One row per offer and release. Staging never changes a published route.
CREATE TABLE catalog_entries (
  version TEXT NOT NULL,
  slug TEXT NOT NULL REFERENCES products(slug),
  operation TEXT NOT NULL,
  parameter TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  contract TEXT NOT NULL,
  PRIMARY KEY (version,slug),
  UNIQUE (version,operation)
) STRICT;
CREATE TABLE catalog_switches (
  seq INTEGER PRIMARY KEY,
  version TEXT NOT NULL,
  previous INTEGER NOT NULL,
  expected INTEGER NOT NULL CHECK(expected>0),
  actor TEXT REFERENCES user(id),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 160),
  request_id TEXT UNIQUE NOT NULL,
  created_at INTEGER NOT NULL DEFAULT(unixepoch())
) STRICT;
CREATE INDEX catalog_versions ON catalog_switches(version);
INSERT INTO catalog_entries
  SELECT 'baseline',p.slug,s.sponsored_id,s.parameter,p.title,p.description,'v1'
  FROM products p JOIN sources s ON s.id=p.source_id
  WHERE s.sponsored_id IS NOT NULL AND p.published=1;
INSERT INTO catalog_switches(version,previous,expected,reason,request_id)
  SELECT 'baseline',0,count(*),'保留迁移时的在售清单','bootstrap' FROM catalog_entries HAVING count(*)>0;
CREATE TRIGGER catalog_sealed BEFORE INSERT ON catalog_entries
WHEN EXISTS(SELECT 1 FROM catalog_switches WHERE version=NEW.version)
BEGIN SELECT RAISE(ABORT,'release_sealed'); END;
CREATE TRIGGER catalog_fixed BEFORE UPDATE ON catalog_entries
BEGIN SELECT RAISE(ABORT,'immutable_manifest'); END;
CREATE TRIGGER catalog_no_delete BEFORE DELETE ON catalog_entries
BEGIN SELECT RAISE(ABORT,'immutable_manifest'); END;
CREATE TRIGGER switch_fixed BEFORE UPDATE ON catalog_switches
BEGIN SELECT RAISE(ABORT,'immutable_switch'); END;
CREATE TRIGGER switch_no_delete BEFORE DELETE ON catalog_switches
BEGIN SELECT RAISE(ABORT,'immutable_switch'); END;
CREATE TRIGGER switch_check BEFORE INSERT ON catalog_switches
WHEN NEW.previous<>coalesce((SELECT max(seq) FROM catalog_switches),0)
  OR NOT EXISTS(SELECT 1 FROM operators WHERE user_id=NEW.actor AND role IN ('admin','catalog'))
  OR NEW.expected<>(SELECT count(*) FROM catalog_entries WHERE version=NEW.version)
  OR EXISTS(SELECT 1 FROM catalog_entries e JOIN products p ON p.slug=e.slug JOIN sources s ON s.id=p.source_id
    WHERE e.version=NEW.version AND (p.price<>1 OR p.currency<>'TST' OR s.id<>e.slug OR
      e.operation IS NOT s.sponsored_id OR e.parameter IS NOT s.parameter))
BEGIN SELECT RAISE(ABORT,'invalid_release'); END;
CREATE TRIGGER switch_catalog AFTER INSERT ON catalog_switches
BEGIN
  UPDATE products SET published=0 WHERE published=1 AND source_id IN (SELECT id FROM sources WHERE sponsored_id IS NOT NULL)
    AND NOT EXISTS(SELECT 1 FROM catalog_entries WHERE version=NEW.version AND slug=products.slug);
  UPDATE products SET published=1,title=e.title,description=e.description
    FROM catalog_entries e WHERE e.version=NEW.version AND e.slug=products.slug
    AND (products.published=0 OR products.title<>e.title OR products.description<>e.description);
  INSERT INTO audit(user_id,action,subject,details)
    VALUES(NEW.actor,'sponsorship_publish',NEW.request_id,
    json_object('version',NEW.version,'reason',NEW.reason,'published',NEW.expected,
      'from',(SELECT version FROM catalog_switches WHERE seq=NEW.previous),'to',NEW.version,
      'enabled',(SELECT count(*) FROM available_products WHERE trial_id IS NOT NULL)));
END;

CREATE VIEW active_catalog AS SELECT * FROM catalog_switches ORDER BY seq DESC LIMIT 1;
CREATE VIEW operation_offers AS
  SELECT p.slug,coalesce(s.sponsored_id,nullif(s.brightdata,'web'),'api:'||p.slug) AS operation,
    s.hostname,s.parameter,p.title,p.price,p.currency
  FROM products p JOIN sources s ON s.id=p.source_id;
CREATE VIEW api_operations AS
  SELECT o.*,CASE WHEN o.operation LIKE 'scrape:%' THEN json_extract(parts,'$[3]')
      WHEN o.operation IN ('google','images','shopping','news','videos','local','maps','reviews','trends','async') THEN 'google'
      WHEN o.operation IN ('company','people') THEN 'business'
      WHEN o.operation LIKE 'api:%' THEN o.hostname ELSE o.operation END AS site,
    CASE WHEN o.operation LIKE 'scrape:%' THEN json_extract(parts,'$[1]') ELSE o.operation END AS object_id,
    CASE WHEN o.operation LIKE 'scrape:%' THEN json_extract(parts,'$[2]') ELSE o.operation END AS method_id,
    coalesce(e.contract,'v1') AS contract,e.version AS release
  FROM (SELECT *,CASE WHEN operation LIKE 'scrape:%' THEN '["'||replace(operation,':','","')||'"]' END AS parts FROM operation_offers) o
  LEFT JOIN catalog_entries e ON e.operation=o.operation AND e.version=(SELECT version FROM active_catalog);
CREATE TABLE order_versions (
  call_id TEXT PRIMARY KEY REFERENCES calls(id),
  operation TEXT NOT NULL,
  title TEXT NOT NULL,
  contract TEXT NOT NULL,
  release TEXT
) STRICT;
INSERT INTO order_versions
  SELECT c.id,o.operation,o.title,o.contract,o.release FROM calls c JOIN api_operations o ON o.slug=c.slug;
CREATE TRIGGER order_snapshot AFTER INSERT ON calls
BEGIN
  INSERT INTO order_versions SELECT NEW.id,operation,title,contract,release FROM api_operations WHERE slug=NEW.slug;
END;
CREATE TRIGGER order_version_fixed BEFORE UPDATE ON order_versions
BEGIN SELECT RAISE(ABORT,'immutable_order_version'); END;
CREATE TRIGGER order_version_no_delete BEFORE DELETE ON order_versions
BEGIN SELECT RAISE(ABORT,'immutable_order_version'); END;

ALTER TABLE calls ADD COLUMN sent_at INTEGER;
ALTER TABLE calls ADD COLUMN upstream_status INTEGER CHECK(upstream_status BETWEEN 100 AND 599);
CREATE TRIGGER dispatch_fixed BEFORE UPDATE OF sent_at,upstream_status ON calls
WHEN OLD.state<>'reserved' OR NEW.state='reserved'
BEGIN SELECT RAISE(ABORT,'immutable_dispatch'); END;
