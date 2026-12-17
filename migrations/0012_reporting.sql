CREATE INDEX ledger_statement ON ledger(user_id,currency,created_at);
CREATE INDEX customer_page ON user(created_at,id);
CREATE INDEX audit_subject ON audit(subject,seq);
CREATE INDEX audit_action ON audit(action,seq);
CREATE INDEX audit_actor ON audit(user_id,seq);
CREATE INDEX key_account_page ON api_keys(user_id,(revoked_at IS NULL),created_at,id);
CREATE INDEX payments_account_page ON payments(user_id,(state='pending'),created_at,id);

CREATE TABLE call_restrictions (
  user_id TEXT PRIMARY KEY REFERENCES user(id),
  operator_id TEXT NOT NULL REFERENCES user(id),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 160),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

CREATE TABLE cost_records (
  seq INTEGER PRIMARY KEY,
  call_id TEXT NOT NULL REFERENCES calls(id),
  revision INTEGER NOT NULL CHECK(revision>0),
  usd_micros INTEGER NOT NULL CHECK(usd_micros BETWEEN 0 AND 10000000000),
  evidence TEXT NOT NULL CHECK(length(trim(evidence)) BETWEEN 3 AND 96),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 160),
  operator_id TEXT NOT NULL REFERENCES user(id),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(call_id,revision)
) STRICT;
CREATE INDEX cost_evidence ON cost_records(evidence);
CREATE VIEW current_costs AS
  SELECT r.* FROM cost_records r WHERE NOT EXISTS (
    SELECT 1 FROM cost_records n WHERE n.call_id=r.call_id AND n.revision>r.revision
  );
CREATE TRIGGER cost_fixed BEFORE UPDATE ON cost_records
BEGIN SELECT RAISE(ABORT,'immutable_cost'); END;
CREATE TRIGGER cost_no_delete BEFORE DELETE ON cost_records
BEGIN SELECT RAISE(ABORT,'immutable_cost'); END;
CREATE TRIGGER cost_audit AFTER INSERT ON cost_records
BEGIN
  INSERT INTO audit(user_id,action,subject,details) VALUES(
    NEW.operator_id,'cost_recorded',NEW.call_id,
    json_object('reason',NEW.reason,'evidence',NEW.evidence,'revision',NEW.revision,
    'from',(SELECT usd_micros FROM cost_records WHERE call_id=NEW.call_id AND revision=NEW.revision-1),
    'to',NEW.usd_micros)
  );
END;
