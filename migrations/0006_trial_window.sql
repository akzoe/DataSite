-- Apply once immediately before launching the survey. Redeploys never reset its clock.
CREATE TABLE trial_window (
  id INTEGER PRIMARY KEY CHECK(id=1),
  starts INTEGER NOT NULL DEFAULT (unixepoch()),
  ends INTEGER GENERATED ALWAYS AS (starts+30*86400) STORED
) STRICT;
INSERT INTO trial_window(id) VALUES(1);

CREATE VIEW trial_feeds(slug,url,field) AS VALUES
  ('earthquakes','https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson','features'),
  ('population','https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?format=json&per_page=5','1'),
  ('weather-alerts','https://api.weather.gov/alerts/active/count','total');

CREATE VIEW trial_products AS
  SELECT p.slug,f.url FROM trial_feeds f JOIN products p USING(slug)
    JOIN sources s ON s.id=p.source_id AND s.url=f.url AND s.field=f.field
  WHERE p.currency='TST' AND s.parameter IS NULL;

CREATE VIEW trial_calls AS
  SELECT c.user_id,c.slug,c.finished_at FROM calls c JOIN trial_products USING(slug), trial_window w
  WHERE c.currency='TST' AND c.state='succeeded' AND c.finished_at>=w.starts AND c.finished_at<w.ends;

CREATE VIEW trial_eligible AS
  SELECT a.user_id FROM trial_audience a,trial_window w
  WHERE a.cohort='unverified' AND unixepoch()>=w.starts AND unixepoch()<w.ends
    AND EXISTS(SELECT 1 FROM trial_calls c WHERE c.user_id=a.user_id);
