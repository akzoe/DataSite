CREATE VIEW expected_entries AS
  SELECT user_id,currency,'credit' AS kind,id AS event_id,amount AS available_delta,0 AS held_delta
    FROM payments WHERE state='approved'
  UNION ALL SELECT user_id,currency,'hold',id,-price,price FROM calls
  UNION ALL SELECT user_id,currency,'release',id,price,-price FROM calls WHERE state='released'
  UNION ALL SELECT user_id,currency,'capture',id,0,-price FROM calls WHERE state='succeeded';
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
    SELECT currency,sum(amount) AS funded FROM payments WHERE state='approved' GROUP BY currency
  ), usage AS (
    SELECT currency,sum(CASE WHEN state='succeeded' THEN price ELSE 0 END) AS charged,
      sum(CASE WHEN state='reserved' THEN price ELSE 0 END) AS pending,
      count(*) AS requests,sum(state='succeeded') AS successes,sum(state='released') AS released
      FROM calls GROUP BY currency
  )
  SELECT currency,coalesce(funded,0) funded,coalesce(charged,0) charged,
    coalesce(available,0) available,coalesce(held,0) held,coalesce(pending,0) pending,
    coalesce(requests,0) requests,coalesce(successes,0) successes,coalesce(released,0) released,
    coalesce(funded,0)-coalesce(charged,0)-coalesce(available,0)-coalesce(held,0) AS difference
  FROM amounts FULL OUTER JOIN funding USING(currency) FULL OUTER JOIN usage USING(currency);
