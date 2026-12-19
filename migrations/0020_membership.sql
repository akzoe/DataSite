-- Monthly membership points. One point pays for one call. Plan payments grant
-- points instead of a USD balance; unused points stop working at expiry and a
-- renewal resets them. Calls beyond the points use the USD wallet as overage.
ALTER TABLE payments ADD COLUMN plan TEXT CHECK(plan IS NULL OR plan IN ('member_5000','member_25000','member_50000'));
ALTER TABLE calls ADD COLUMN points INTEGER NOT NULL DEFAULT 0 CHECK(points IN (0,1));

CREATE TABLE memberships (
  user_id TEXT PRIMARY KEY REFERENCES user(id),
  plan TEXT NOT NULL CHECK(plan IN ('member_5000','member_25000','member_50000')),
  points INTEGER NOT NULL CHECK(points>=0),
  expires_at INTEGER NOT NULL
) STRICT;

DROP TRIGGER payment_credit;
CREATE TRIGGER payment_credit AFTER UPDATE OF state ON payments WHEN NEW.state='approved'
BEGIN
  INSERT INTO ledger(user_id,currency,kind,event_id,available_delta,held_delta)
    SELECT NEW.user_id,NEW.currency,'credit',NEW.id,NEW.amount,0 WHERE NEW.plan IS NULL;
  INSERT INTO memberships(user_id,plan,points,expires_at)
    SELECT NEW.user_id,NEW.plan,
      CASE NEW.plan WHEN 'member_5000' THEN 5000 WHEN 'member_25000' THEN 25000 ELSE 50000 END,
      unixepoch()+2592000
    WHERE NEW.plan IS NOT NULL
  ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan,points=excluded.points,
    expires_at=max(memberships.expires_at,unixepoch())+2592000;
END;

DROP TRIGGER call_reserve;
CREATE TRIGGER call_reserve AFTER INSERT ON calls
BEGIN
  INSERT INTO ledger(user_id,currency,kind,event_id,available_delta,held_delta)
    SELECT NEW.user_id,NEW.currency,'hold',NEW.id,-NEW.price,NEW.price WHERE NEW.points=0;
  SELECT RAISE(ABORT,'points_unavailable') WHERE NEW.points>0 AND NOT EXISTS(
    SELECT 1 FROM memberships WHERE user_id=NEW.user_id AND points>=NEW.points AND expires_at>unixepoch());
  UPDATE memberships SET points=points-NEW.points WHERE user_id=NEW.user_id AND NEW.points>0;
END;

DROP TRIGGER call_settle;
CREATE TRIGGER call_settle AFTER UPDATE OF state ON calls
BEGIN
  INSERT INTO ledger(user_id,currency,kind,event_id,available_delta,held_delta)
    SELECT NEW.user_id,NEW.currency,CASE NEW.state WHEN 'succeeded' THEN 'capture' ELSE 'release' END,
    NEW.id,CASE NEW.state WHEN 'succeeded' THEN 0 ELSE NEW.price END,-NEW.price WHERE NEW.points=0;
  UPDATE memberships SET points=points+NEW.points
    WHERE user_id=NEW.user_id AND NEW.points>0 AND NEW.state='released';
END;

DROP VIEW discrepancies;
DROP VIEW expected_entries;
DROP VIEW totals;
CREATE VIEW expected_entries AS
  SELECT user_id,currency,'credit' AS kind,id AS event_id,amount AS available_delta,0 AS held_delta
    FROM payments WHERE state='approved' AND plan IS NULL
  UNION ALL SELECT user_id,currency,'hold',id,-price,price FROM calls WHERE points=0
  UNION ALL SELECT user_id,currency,'release',id,price,-price FROM calls WHERE state='released' AND points=0
  UNION ALL SELECT user_id,currency,'capture',id,0,-price FROM calls WHERE state='succeeded' AND points=0;
CREATE VIEW discrepancies AS
  WITH posted AS (
    SELECT user_id,currency,kind,event_id,available_delta,held_delta FROM ledger
  ), missing AS (SELECT * FROM expected_entries EXCEPT SELECT * FROM posted),
  extra AS (SELECT * FROM posted EXCEPT SELECT * FROM expected_entries),
  balances AS (
    SELECT user_id,currency,sum(available_delta) AS available,sum(held_delta) AS held
    FROM ledger GROUP BY user_id,currency
  )
  SELECT 'missing_'||kind AS reason,event_id,user_id,currency FROM missing
  UNION ALL SELECT 'extra_'||kind,event_id,user_id,currency FROM extra
  UNION ALL SELECT 'wallet',NULL,coalesce(b.user_id,w.user_id),coalesce(b.currency,w.currency)
    FROM balances b FULL OUTER JOIN wallets w USING(user_id,currency)
    WHERE b.available IS NOT w.available OR b.held IS NOT w.held
  UNION ALL SELECT 'expired_hold',id,user_id,currency FROM calls
    WHERE state='reserved' AND created_at<=unixepoch()-120;
CREATE VIEW totals AS
  WITH amounts AS (
    SELECT currency,sum(available) AS available,sum(held) AS held FROM wallets GROUP BY currency
  ), funding AS (
    SELECT currency,sum(amount) AS funded FROM payments WHERE state='approved' AND plan IS NULL GROUP BY currency
  ), usage AS (
    SELECT currency,sum(CASE WHEN state='succeeded' AND points=0 THEN price ELSE 0 END) AS charged,
      sum(CASE WHEN state='reserved' AND points=0 THEN price ELSE 0 END) AS pending,
      count(*) AS requests,sum(state='succeeded') AS successes,sum(state='released') AS released
      FROM calls GROUP BY currency
  )
  SELECT currency,coalesce(funded,0) funded,coalesce(charged,0) charged,
    coalesce(available,0) available,coalesce(held,0) held,coalesce(pending,0) pending,
    coalesce(requests,0) requests,coalesce(successes,0) successes,coalesce(released,0) released,
    coalesce(funded,0)-coalesce(charged,0)-coalesce(available,0)-coalesce(held,0) AS difference
  FROM amounts FULL OUTER JOIN funding USING(currency) FULL OUTER JOIN usage USING(currency);