CREATE TABLE trial_feedback (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  offer TEXT NOT NULL CHECK(offer='usd-cent-1000-v1'),
  opened_at INTEGER NOT NULL DEFAULT (unixepoch()),
  choice TEXT CHECK(choice IN ('accept','direct','price','fit')),
  answered_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  CHECK((choice IS NULL)=(answered_at IS NULL))
) STRICT;
CREATE VIEW trial_audience AS
  SELECT u.id AS user_id,
    CASE WHEN EXISTS(SELECT 1 FROM operators o WHERE o.user_id=u.id) THEN 'operator'
      WHEN u.email LIKE '%.invalid' OR u.email LIKE '%.test' OR u.email LIKE '%.localhost'
        OR u.email LIKE '%.example' OR lower(substr(u.email,instr(u.email,'@')+1))
          IN ('example.org','example.com','example.net') THEN 'reserved'
      ELSE 'unverified' END AS cohort,
    EXISTS(SELECT 1 FROM calls c WHERE c.user_id=u.id AND c.currency='TST' AND c.state='succeeded'
      AND c.slug IN ('earthquakes','weather-alerts','population')) AS tried
    FROM user u;
