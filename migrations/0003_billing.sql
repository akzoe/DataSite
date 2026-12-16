CREATE TABLE wallets (
  user_id TEXT NOT NULL REFERENCES user(id), currency TEXT NOT NULL,
  available INTEGER NOT NULL DEFAULT 0 CHECK(available>=0),
  held INTEGER NOT NULL DEFAULT 0 CHECK(held>=0),
  CHECK(available+held<=100000000000),
  PRIMARY KEY(user_id,currency)
) STRICT;

CREATE TABLE payments (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user(id), currency TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 10000000),
  nonce TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
  reference TEXT, reviewer TEXT REFERENCES user(id), note TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()), reviewed_at INTEGER,
  UNIQUE(user_id,nonce), UNIQUE(currency,reference),
  CHECK((state='pending' AND reviewer IS NULL AND reviewed_at IS NULL AND reference IS NULL)
     OR (state='approved' AND reviewer IS NOT NULL AND reviewed_at IS NOT NULL AND reference IS NOT NULL AND length(reference)>=6)
     OR (state='rejected' AND reviewer IS NOT NULL AND reviewed_at IS NOT NULL AND reference IS NULL AND note IS NOT NULL)),
  CHECK(currency='TST' OR reviewer IS NULL OR reviewer<>user_id)
) STRICT;
CREATE INDEX payments_user ON payments(user_id,created_at);
CREATE INDEX payments_queue ON payments(state,created_at);
CREATE TRIGGER payment_init BEFORE INSERT ON payments WHEN NEW.state<>'pending'
BEGIN SELECT RAISE(ABORT, 'invalid_initial_payment'); END;
CREATE TRIGGER payment_review BEFORE UPDATE ON payments
WHEN OLD.state<>'pending' OR NEW.state='pending' OR NEW.id<>OLD.id OR NEW.nonce<>OLD.nonce
  OR NEW.amount<>OLD.amount OR NEW.currency<>OLD.currency OR NEW.user_id<>OLD.user_id
  OR NEW.created_at<>OLD.created_at OR (NOT EXISTS(SELECT 1 FROM operators WHERE user_id=NEW.reviewer)
  AND NOT (NEW.currency='TST' AND NEW.reviewer=NEW.user_id AND NEW.nonce='TRIAL'
    AND NEW.amount=100 AND NEW.state='approved' AND NEW.reference='TRIAL-'||NEW.user_id))
BEGIN SELECT RAISE(ABORT, 'invalid_review'); END;
CREATE TRIGGER payment_delete BEFORE DELETE ON payments
BEGIN SELECT RAISE(ABORT, 'immutable_payment'); END;

CREATE TABLE calls (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, key_id TEXT NOT NULL, currency TEXT NOT NULL,
  slug TEXT NOT NULL, price INTEGER NOT NULL, nonce TEXT NOT NULL, fingerprint TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'reserved', result TEXT, failure TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()), finished_at INTEGER,
  UNIQUE(user_id,currency,nonce),
  FOREIGN KEY(key_id,user_id,currency) REFERENCES api_keys(id,user_id,currency),
  FOREIGN KEY(slug,currency,price) REFERENCES products(slug,currency,price),
  CHECK((state='reserved' AND finished_at IS NULL AND result IS NULL AND failure IS NULL)
    OR (state='succeeded' AND finished_at IS NOT NULL AND failure IS NULL)
    OR (state='released' AND finished_at IS NOT NULL AND result IS NULL AND failure IS NOT NULL))
) STRICT;
CREATE INDEX calls_user ON calls(user_id,created_at);
CREATE INDEX calls_reserved ON calls(created_at) WHERE state='reserved';
CREATE INDEX calls_cache ON calls(finished_at) WHERE result IS NOT NULL;
CREATE TRIGGER call_init BEFORE INSERT ON calls WHEN NEW.state<>'reserved'
BEGIN SELECT RAISE(ABORT, 'invalid_initial_call'); END;
CREATE TRIGGER call_fixed BEFORE UPDATE OF id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at ON calls
BEGIN SELECT RAISE(ABORT, 'immutable_call'); END;
CREATE TRIGGER call_finish BEFORE UPDATE OF state,finished_at,failure ON calls
WHEN OLD.state<>'reserved' OR NEW.state='reserved' OR (NEW.state='succeeded' AND NEW.result IS NULL)
BEGIN SELECT RAISE(ABORT, 'invalid_settlement'); END;
CREATE TRIGGER call_cache BEFORE UPDATE OF result ON calls
WHEN OLD.state<>'reserved' AND (OLD.state<>'succeeded' OR NEW.result IS NOT NULL OR OLD.finished_at>unixepoch()-86400)
BEGIN SELECT RAISE(ABORT, 'immutable_result'); END;
CREATE TRIGGER call_delete BEFORE DELETE ON calls
BEGIN SELECT RAISE(ABORT, 'immutable_call'); END;

CREATE TABLE ledger (
  seq INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user(id), currency TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('credit','hold','capture','release')),
  event_id TEXT NOT NULL, available_delta INTEGER NOT NULL, held_delta INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()), UNIQUE(kind,event_id),
  CHECK((kind='credit' AND available_delta>0 AND held_delta=0)
    OR (kind='hold' AND available_delta<0 AND held_delta=-available_delta)
    OR (kind='capture' AND available_delta=0 AND held_delta<0)
    OR (kind='release' AND available_delta>0 AND held_delta=-available_delta))
) STRICT;
CREATE INDEX ledger_user ON ledger(user_id,seq);
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger
BEGIN SELECT RAISE(ABORT, 'immutable_ledger'); END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger
BEGIN SELECT RAISE(ABORT, 'immutable_ledger'); END;

CREATE TRIGGER payment_credit AFTER UPDATE OF state ON payments WHEN NEW.state='approved'
BEGIN
  INSERT INTO ledger(user_id,currency,kind,event_id,available_delta,held_delta)
    VALUES(NEW.user_id,NEW.currency,'credit',NEW.id,NEW.amount,0);
END;
CREATE TRIGGER call_reserve AFTER INSERT ON calls
BEGIN
  INSERT INTO ledger(user_id,currency,kind,event_id,available_delta,held_delta)
    VALUES(NEW.user_id,NEW.currency,'hold',NEW.id,-NEW.price,NEW.price);
END;
CREATE TRIGGER call_settle AFTER UPDATE OF state ON calls
BEGIN
  INSERT INTO ledger(user_id,currency,kind,event_id,available_delta,held_delta)
    VALUES(NEW.user_id,NEW.currency,CASE NEW.state WHEN 'succeeded' THEN 'capture' ELSE 'release' END,
    NEW.id,CASE NEW.state WHEN 'succeeded' THEN 0 ELSE NEW.price END,-NEW.price);
END;
CREATE TRIGGER ledger_post AFTER INSERT ON ledger
BEGIN
  INSERT INTO wallets(user_id,currency) SELECT NEW.user_id,NEW.currency
    WHERE NOT EXISTS(SELECT 1 FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency);
  UPDATE wallets SET available=available+NEW.available_delta,held=held+NEW.held_delta
    WHERE user_id=NEW.user_id AND currency=NEW.currency;
END;
