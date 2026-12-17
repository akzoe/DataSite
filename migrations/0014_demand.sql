-- The original three-feed experiment keeps its start time, choices and eligibility.
CREATE TABLE directory_window (
  id INTEGER PRIMARY KEY CHECK(id=1),
  starts INTEGER NOT NULL DEFAULT(unixepoch()),
  ends INTEGER GENERATED ALWAYS AS (starts+30*86400) STORED
) STRICT;
INSERT INTO directory_window(id) VALUES(1);
CREATE TABLE directory_feedback (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  offer TEXT NOT NULL CHECK(offer='directory-usd-3-v1'),
  opened_at INTEGER NOT NULL DEFAULT(unixepoch()),
  choice TEXT CHECK(choice IN ('accept','direct','price','fit')),
  answered_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  CHECK((choice IS NULL)=(answered_at IS NULL))
) STRICT;
CREATE VIEW directory_eligible AS
  SELECT a.user_id FROM trial_audience a,directory_window w
  WHERE a.cohort='unverified' AND unixepoch()>=w.starts AND unixepoch()<w.ends
    AND EXISTS(SELECT 1 FROM calls c WHERE c.user_id=a.user_id AND c.sponsored=1 AND c.currency='TST'
      AND c.state='succeeded' AND c.finished_at>=w.starts AND c.finished_at<w.ends);
CREATE TABLE interest_events (
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  event TEXT NOT NULL CHECK(event IN ('search','view_public','view_directory')),
  created_at INTEGER NOT NULL DEFAULT(unixepoch()),
  PRIMARY KEY(user_id,event)
) STRICT;
CREATE VIEW offer_demand AS
  WITH periods(offer,price,starts,ends,view_event) AS (
    SELECT 'usd-cent-1000-v1',10,starts,ends,'view_public' FROM trial_window
    UNION ALL SELECT 'directory-usd-3-v1',3,starts,ends,'view_directory' FROM directory_window
  ), feedback AS (
    SELECT user_id,offer,choice,opened_at FROM trial_feedback
    UNION ALL SELECT user_id,offer,choice,opened_at FROM directory_feedback
  ), usage AS (
    SELECT p.offer,c.user_id,count(*) AS orders,
      sum(c.state='succeeded' AND c.finished_at<p.ends) AS successes
    FROM periods p JOIN calls c ON c.created_at>=p.starts AND c.created_at<p.ends AND c.currency='TST'
    WHERE (p.view_event='view_directory' AND c.sponsored=1)
      OR (p.view_event='view_public' AND c.slug IN (SELECT slug FROM trial_products))
    GROUP BY p.offer,c.user_id
  ), customers AS (SELECT user_id FROM trial_audience WHERE cohort='unverified')
  SELECT p.offer,p.price,p.starts,p.ends,
    count(q.user_id) AS searched,count(v.user_id) AS viewed,
    count(*) FILTER(WHERE EXISTS(SELECT 1 FROM api_keys k WHERE k.user_id=a.user_id AND k.currency='TST'
      AND k.created_at>=p.starts AND k.created_at<p.ends)) AS issued,
    count(t.user_id) AS first_call,count(*) FILTER(WHERE t.successes>0) AS successful,
    count(*) FILTER(WHERE t.orders>=2) AS repeated,count(*) FILTER(WHERE t.successes>=2) AS repeat_success,
    count(f.user_id) AS opened,count(f.choice) AS answered,
    count(*) FILTER(WHERE f.choice='accept') AS interested,
    count(*) FILTER(WHERE f.choice='direct') AS direct,
    count(*) FILTER(WHERE f.choice='price') AS too_expensive,
    count(*) FILTER(WHERE f.choice='fit') AS poor_fit
  FROM periods p LEFT JOIN customers a ON true
    LEFT JOIN interest_events q ON q.user_id=a.user_id AND q.event='search' AND q.created_at>=p.starts AND q.created_at<p.ends
    LEFT JOIN interest_events v ON v.user_id=a.user_id AND v.event=p.view_event AND v.created_at>=p.starts AND v.created_at<p.ends
    LEFT JOIN usage t ON t.user_id=a.user_id AND t.offer=p.offer
    LEFT JOIN feedback f ON f.user_id=a.user_id AND f.offer=p.offer AND f.opened_at>=p.starts AND f.opened_at<p.ends
  GROUP BY p.offer;
